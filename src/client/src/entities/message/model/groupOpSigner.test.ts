import { readFileSync } from 'node:fs'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { Keyring, KeyStore, ServedGroupOp } from '@/shared/crypto'
import { ApiError } from '@/shared/lib'
import type { IMessagesApi } from '../api/IMessagesApi'
import {
  GroupActionUnavailable,
  type SignerDeps,
  signCreate,
  signedAction,
  signNext,
  withFreshOp,
} from './groupOpSigner'

// GRP-10 : la signature est éprouvée dans shared/crypto ; ici, une signature factice rend la requête signée.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  signGroupOp: (keyring: Keyring, request: Record<string, unknown>) =>
    Promise.resolve({ ...request, actorId: keyring.userId, signature: 'S'.repeat(86) }),
  ownCertificateSerial: () => Promise.resolve('C'.repeat(22)),
  newGroupId: () => `01a1b358-2220-70a1-a2a3-${String(Math.random()).slice(2, 14).padEnd(12, '0')}`,
}))

const document = JSON.parse(
  readFileSync(new URL('../../../../../protocol/vectors/group-ops.json', import.meta.url), 'utf8'),
) as {
  conversationId: string
  chain: { fields: Record<string, unknown>; signature: string; opHash: string }[]
}
const GROUP = document.conversationId
const CHAIN: ServedGroupOp[] = document.chain.map(({ fields, signature }) => ({
  conversationId: fields.conversationId as string,
  seq: Number(fields.seq),
  actorId: fields.actorId as string,
  type: fields.type as ServedGroupOp['type'],
  prevHash: fields.prevHash as string,
  actorCertSerial: fields.actorCertSerial as string,
  targets: fields.targets as string[],
  name: fields.name as string,
  at: Number(fields.at),
  signature,
}))
const CAROL = '0192f7a1-ffff-7000-8000-0000000ca201'
const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
const NOW = 1_794_010_800_123

function deps(
  keyring: Keyring | null = { userId: CAROL } as Keyring,
): SignerDeps & { reads: number[] } {
  const reads: number[] = []
  const api = {
    groupOps: (_id: string, after: number) => {
      reads.push(after)
      return Promise.resolve({ items: CHAIN.filter((op) => op.seq > after), next: null })
    },
  } as unknown as IMessagesApi
  return {
    reads,
    client: new QueryClient(),
    api,
    store: { loadKeyring: () => Promise.resolve(keyring ?? undefined) } as unknown as KeyStore,
    now: () => NOW,
  }
}

describe('entities/message : opérations de groupe signées par le client (GRP-10, GRP-11, ADR 0051)', () => {
  it('GRP-10 : l’opération suivante reprend le seq et l’opHash du journal relu, cibles triées, nom NFC', async () => {
    const d = deps()

    const op = await signNext(d, CAROL, GROUP, 5, [], 'Été'.normalize('NFD'))

    expect(op).toEqual({
      seq: 7,
      prevHash: document.chain[5]?.opHash,
      actorCertSerial: 'C'.repeat(22),
      at: new Date(NOW).toISOString(),
      signature: 'S'.repeat(86),
    })
    expect(d.reads).toEqual([0])
  })

  it('GRP-10 : CREATE porte un identifiant neuf, seq 1, 32 zéros et tous les membres, créateur compris', async () => {
    const sent: { id: string; op: unknown }[] = []

    await signCreate(deps(), CAROL, [BOB], 'Ski', (id, op) => {
      sent.push({ id, op })
      return Promise.resolve(id)
    })

    expect(sent).toHaveLength(1)
    expect(sent[0]?.op).toMatchObject({ seq: 1, prevHash: 'A'.repeat(43) })
  })

  it('GRP-11 : STALE_GROUP_STATE relit, recalcule et renvoie, trois fois au plus ; une autre erreur ne se rejoue pas', async () => {
    const stale = new ApiError(409, 'STALE_GROUP_STATE')
    const always = vi.fn(() => Promise.reject(stale))
    const once = vi.fn().mockRejectedValueOnce(stale).mockResolvedValueOnce('ok')
    const forbidden = vi.fn(() => Promise.reject(new ApiError(403, 'FORBIDDEN')))

    await expect(withFreshOp(always)).rejects.toBe(stale)
    expect(always).toHaveBeenCalledTimes(4)
    expect(await withFreshOp(once)).toBe('ok')
    await expect(withFreshOp(forbidden)).rejects.toBeInstanceOf(ApiError)
    expect(forbidden).toHaveBeenCalledTimes(1)
  })

  it('GRP-11 : un identifiant de groupe déjà pris en fait tirer un autre', async () => {
    const ids: string[] = []

    await signCreate(deps(), CAROL, [BOB], 'Ski', (id) => {
      ids.push(id)
      return ids.length === 1
        ? Promise.reject(new ApiError(409, 'STALE_GROUP_STATE'))
        : Promise.resolve(id)
    })

    expect(ids).toHaveLength(2)
    expect(ids[0]).not.toBe(ids[1])
  })

  it('GRP-13 : sans trousseau, ou sur un journal qui ne se rejoue pas, aucun ajout n’est signé', async () => {
    await expect(signNext(deps(null), CAROL, GROUP, 4, [], '')).rejects.toBeInstanceOf(
      GroupActionUnavailable,
    )
    const broken = deps()
    broken.client.setQueryData(['group-ops', GROUP], CHAIN.slice(1))
    await expect(signNext(broken, CAROL, GROUP, 2, [BOB], '')).rejects.toBeInstanceOf(
      GroupActionUnavailable,
    )
  })

  it('ADR 0053 décision 4 : LEAVE se signe sur la dernière opération servie, même si le journal ne se rejoue pas', async () => {
    const broken = deps()
    broken.client.setQueryData(['group-ops', GROUP], CHAIN.slice(1))

    await expect(signNext(broken, CAROL, GROUP, 4, [], '')).resolves.toMatchObject({
      seq: 7,
      prevHash: document.chain[5]?.opHash,
    })
  })

  it('ADR 0052 décision 5 : ajout, retrait et renommage ne se signent que sur un groupe vérifié ; le départ, toujours', async () => {
    const send = vi.fn(() => Promise.resolve('envoyé'))
    const pending = deps()

    await expect(signedAction(pending, CAROL, GROUP, 2, [BOB], '', send)).rejects.toBeInstanceOf(
      GroupActionUnavailable,
    )
    await expect(signedAction(pending, CAROL, GROUP, 5, [], 'Nom', send)).rejects.toBeInstanceOf(
      GroupActionUnavailable,
    )
    expect(send).not.toHaveBeenCalled()
    await expect(signedAction(pending, CAROL, GROUP, 4, [], '', send)).resolves.toBe('envoyé')

    const verified = deps()
    verified.client.setQueryData(['group-verdict', GROUP], {
      state: 'verified',
      members: [],
      seq: 6,
      opHash: document.chain[5]?.opHash,
    })
    await expect(signedAction(verified, CAROL, GROUP, 5, [], 'Nom', send)).resolves.toBe('envoyé')
  })

  it('ADR 0053 décision 5 : une tête relue au-delà de la tête vérifiée attend son verdict, ou rien n’est signé', async () => {
    const send = vi.fn(() => Promise.resolve('envoyé'))
    const behind = { ...deps(), verifiedWait: 50 }
    behind.client.setQueryData(['group-verdict', GROUP], {
      state: 'verified',
      members: [],
      seq: 5,
      opHash: document.chain[4]?.opHash,
    })

    await expect(signedAction(behind, CAROL, GROUP, 5, [], 'Nom', send)).rejects.toBeInstanceOf(
      GroupActionUnavailable,
    )
    expect(send).not.toHaveBeenCalled()

    const caughtUp = { ...deps(), verifiedWait: 1_000 }
    caughtUp.client.setQueryData(['group-verdict', GROUP], {
      state: 'verified',
      members: [],
      seq: 5,
    })
    setTimeout(() => {
      caughtUp.client.setQueryData(['group-verdict', GROUP], {
        state: 'verified',
        members: [],
        seq: 6,
        opHash: document.chain[5]?.opHash,
      })
    }, 20)
    await expect(signedAction(caughtUp, CAROL, GROUP, 5, [], 'Nom', send)).resolves.toBe('envoyé')
  })

  it('ADR 0053 décision 5 : une tête vérifiée de même seq mais d’une autre empreinte n’autorise aucune signature', async () => {
    const send = vi.fn(() => Promise.resolve('envoyé'))
    const other = { ...deps(), verifiedWait: 50 }
    other.client.setQueryData(['group-verdict', GROUP], {
      state: 'verified',
      members: [],
      seq: 6,
      opHash: 'B'.repeat(43),
    })

    await expect(signedAction(other, CAROL, GROUP, 5, [], 'Nom', send)).rejects.toBeInstanceOf(
      GroupActionUnavailable,
    )
    expect(send).not.toHaveBeenCalled()
  })

  it('ADR 0053 décision 5, A10 : la lecture du signataire ne raccourcit jamais le journal en cache', async () => {
    const d = deps()
    d.client.setQueryData(['group-ops', GROUP], CHAIN.slice(0, 5))
    // Pendant la lecture, group.op complète le cache ; la page du signataire revient vide.
    const racing = {
      ...d,
      api: {
        groupOps: () => {
          d.client.setQueryData(['group-ops', GROUP], CHAIN)
          return Promise.resolve({ items: [], next: null })
        },
      } as unknown as IMessagesApi,
    }

    await signNext(racing, CAROL, GROUP, 4, [], '')

    expect(d.client.getQueryData<readonly ServedGroupOp[]>(['group-ops', GROUP])).toHaveLength(6)
  })
})
