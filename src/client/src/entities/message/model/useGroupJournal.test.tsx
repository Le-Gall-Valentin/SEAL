import { describe, expect, it, vi } from 'vitest'
import { commands } from 'vitest/browser'
import { renderHook } from 'vitest-browser-react'
import type { Member } from '@/entities/conversation/@x/message'
import type { Keyring, ServedGroupOp } from '@/shared/crypto'
import { BOB_RECEIPT_KEY, PHANTOM } from './testing/fakeOpen'
import { setup } from './testing/harness'
import { type GroupView, useGroupJournal } from './useGroupJournal'

// GRP-12 : la cryptographie des opérations est éprouvée dans shared/crypto ; ici, la signature factice dit si elles
// valent. Les opHash et la chaîne sont les vrais, ceux des vecteurs.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  verifyGroupOpFrom: (await import('./testing/fakeOpen')).fakeVerifyGroupOpFrom,
  verifyCrl: (await import('./testing/fakeOpen')).fakeVerifyCrl,
}))

const document = JSON.parse(await commands.readFile('../protocol/vectors/group-ops.json')) as {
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
const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
const CAROL = '0192f7a1-ffff-7000-8000-0000000ca201'
const ME = CAROL
// ADR 0052 (décision 2) : Carol signe l'opération 5 ; son trousseau porte l'IK que rend la vérification factice.
const KEYRING = { userId: ME, identityPublicKey: BOB_RECEIPT_KEY.ikPublic } as unknown as Keyring

function member(userId: string, role: Member['role']): Member {
  return { userId, username: userId.slice(-4), displayName: userId.slice(-4), role, deleted: false }
}

const VIEW: GroupView = {
  id: GROUP,
  name: 'Équipe 8INF138 — révisions',
  members: [member(CAROL, 'ADMIN'), member(BOB, 'MEMBER')],
}

describe('entities/message : journal vérifié d’un groupe (GRP-12, GRP-13, ADR 0051)', () => {
  it('GRP-12 : la chaîne entière depuis CREATE donne les membres, l’administrateur et le nom de la vue', async () => {
    const { wrapper, client } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })

    await expect.poll(() => result.current.state).toBe('verified')
    expect(result.current.state === 'verified' && result.current.group.admin).toBe(CAROL)
    // ADR 0051 (décision 11) : le verdict reste en cache pour l'aperçu de la liste.
    expect(client.getQueryData(['group-verdict', GROUP])).toEqual({
      state: 'verified',
      members: expect.arrayContaining([CAROL, BOB]) as unknown,
      seq: 6,
      opHash: document.chain[5]?.opHash,
    })
    expect(result.current.state === 'verified' && result.current.history).toHaveLength(6)
  })

  it('GRP-13 : une signature refusée marque le groupe compromis', async () => {
    const forged = CHAIN.map((op) => (op.seq === 2 ? { ...op, signature: 'forged' } : op))
    const { wrapper } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, forged]]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })

    await expect.poll(() => result.current).toEqual({ state: 'compromised', reason: 'signature' })
  })

  it('GRP-13 : une opération crue puis resservie modifiée sous la même signature est refusée', async () => {
    const { wrapper, client } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })
    await expect.poll(() => result.current.state).toBe('verified')

    // Même seq, même signature, cible changée : la signature réelle ne couvre plus l'opération.
    const tampered = CHAIN.map((op) => (op.seq === 2 ? { ...op, targets: [PHANTOM] } : op))
    client.setQueryData(['group-ops', GROUP], tampered)

    // ADR 0053 (décision 1) : la tête retenue, que l'opération modifiée ne redonne plus, refuse avant la signature.
    await expect.poll(() => result.current).toEqual({ state: 'compromised', reason: 'chain' })
  })

  it('GRP-13 : un chaînage cassé marque le groupe compromis', async () => {
    const broken = CHAIN.map((op) => (op.seq === 3 ? { ...op, prevHash: 'A'.repeat(43) } : op))
    const { wrapper } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, broken]]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })

    await expect.poll(() => result.current).toEqual({ state: 'compromised', reason: 'chain' })
  })

  it('GRP-13, 16.1 « Membre fantôme » : une liste du serveur différente, relue, marque le groupe compromis', async () => {
    const { wrapper, client } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    const phantom = {
      ...VIEW,
      members: [...VIEW.members, member(ME.replace('ca201', 'ca202'), 'MEMBER')],
    }
    const refresh = vi.fn(() => Promise.resolve())
    const { result } = await renderHook(() => useGroupJournal(phantom, ME, refresh), { wrapper })

    await expect
      .poll(() => result.current)
      .toMatchObject({ state: 'compromised', reason: 'server_list' })
    expect(refresh).toHaveBeenCalledTimes(1)
    // ADR 0053 (décision 2) : le journal, cru, juge toujours l'étape 8 ; le fantôme n'y figure pas.
    const current = result.current
    expect(current.state === 'compromised' && current.history).toHaveLength(6)
    // ADR 0052 (décision 5) : le panneau du groupe ne montre que les membres du journal, sans le fantôme.
    const standing = client.getQueryData<{ members: string[] }>(['group-verdict', GROUP])
    expect([...(standing?.members ?? [])].sort()).toEqual([BOB, CAROL].sort())
  })

  it('ADR 0052 décision 2 : une opération de soi signée par une autre IK, sous un certificat valide, marque le groupe compromis', async () => {
    const { wrapper } = setup([], {
      keyring: {
        ...KEYRING,
        identityPublicKey: new Uint8Array(32).fill(0x99),
      } as unknown as Keyring,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })

    await expect.poll(() => result.current).toEqual({ state: 'compromised', reason: 'signature' })
  })

  it('ADR 0052 décision 6 : une vue en retard finit vérifiée sans paraître compromise, même rejugée pendant sa relecture', async () => {
    const { wrapper, client } = setup([], { keyring: KEYRING, groupOps: new Map([[GROUP, CHAIN]]) })
    let current: GroupView = { ...VIEW, name: 'Ancien nom' }
    let release: () => void = () => undefined
    const seen: string[] = []
    const refresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = () => {
            current = VIEW
            resolve()
          }
        }),
    )
    const { result, rerender } = await renderHook(
      () => {
        const verdict = useGroupJournal(current, ME, refresh)
        seen.push(verdict.state)
        return verdict
      },
      { wrapper },
    )
    await expect.poll(() => refresh.mock.calls.length).toBe(1)

    // KEY-51 : une acceptation de clé pendant la relecture fait rejuger le même journal contre la même vue.
    client.setQueryData(['contacts', ME, 'version'], 1)
    // Le rejugement va à son terme avant la fin de la relecture.
    await new Promise((resolve) => setTimeout(resolve, 300))
    release()
    await rerender()

    await expect.poll(() => result.current.state).toBe('verified')
    expect(seen).not.toContain('compromised')
  })

  it('ADR 0052 décision 6, KEY-14 : une nouvelle CRL qui révoque un acteur avant son opération fait rejuger le journal', async () => {
    const { wrapper, client, clock } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })
    await expect.poll(() => result.current.state).toBe('verified')

    const bob = CHAIN[1]
    client.setQueryData(['authority', 'crl'], {
      crl: {
        issuedAt: clock.now() + 1,
        nextUpdate: clock.now() + 3_600_001,
        revokedAt: (serial: string) => (serial === bob?.actorCertSerial ? bob.at - 1 : undefined),
      },
      readAt: clock.now(),
    })

    await expect.poll(() => result.current).toEqual({ state: 'compromised', reason: 'signature' })
  })

  it('ADR 0053 décision 1 : un journal vérifié retient sa tête ; un journal servi sans elle est cassé', async () => {
    const opHash = document.chain[5]?.opHash ?? ''
    const kept = setup([], { keyring: KEYRING, groupOps: new Map([[GROUP, CHAIN]]) })
    const first = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper: kept.wrapper,
    })
    await expect.poll(() => first.result.current.state).toBe('verified')
    await expect.poll(() => kept.groupHeads.get(GROUP)?.opHash).toBe(opHash)

    const replaced = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
      groupHeads: new Map([
        [GROUP, { ownerId: ME, conversationId: GROUP, seq: 6, opHash: 'B'.repeat(43) }],
      ]),
    })
    const second = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper: replaced.wrapper,
    })
    await expect
      .poll(() => second.result.current)
      .toEqual({ state: 'compromised', reason: 'chain' })
  })

  it('KEY-51 (décision 8) : une clé d’acteur changée met le groupe en attente de son acceptation', async () => {
    const alice = CHAIN[0]?.actorId ?? ''
    const { wrapper } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
      contacts: new Map([
        [
          alice,
          {
            ownerId: ME,
            userId: alice,
            certSerial: new Uint8Array(16).fill(1),
            ikPublic: new Uint8Array(32).fill(0x0c),
            notBefore: 0,
            firstSeenAt: 0,
            verifiedAt: null,
            pending: null,
            formerIkPublics: [],
          },
        ],
      ]),
    })
    const { result } = await renderHook(() => useGroupJournal(VIEW, ME, () => Promise.resolve()), {
      wrapper,
    })

    await expect.poll(() => result.current.state).toBe('key_changed')
  })

  it('AUTH-52 : une page passive ne lit pas le journal ; la prochaine action le lit', async () => {
    const { wrapper, clock, opsReads } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    const { result, rerender } = await renderHook(
      (props?: { readonly view: GroupView | null }) =>
        useGroupJournal(props?.view ?? null, ME, () => Promise.resolve()),
      { wrapper, initialProps: { view: null as GroupView | null } },
    )
    clock.at += 61_000

    await rerender({ view: VIEW })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(opsReads).toEqual([])
    expect(result.current.state).toBe('pending')
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => result.current.state).toBe('verified')
  })

  it('AUTH-52, A10 : un certificat à lire sur une page passive laisse le groupe en attente ; la prochaine action le vérifie', async () => {
    const { wrapper, client, clock, serials } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN]]),
    })
    client.setQueryData(['group-ops', GROUP], CHAIN)
    const { result, rerender } = await renderHook(
      (props?: { readonly view: GroupView | null }) =>
        useGroupJournal(props?.view ?? null, ME, () => Promise.resolve()),
      { wrapper, initialProps: { view: null as GroupView | null } },
    )
    clock.at += 61_000

    await rerender({ view: VIEW })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.state).toBe('pending')
    expect(serials).toEqual([])
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => result.current.state).toBe('verified')
  })

  it('ADR 0053 décision 2 : pendant la relecture d’un écart avec la vue, le verdict en attente garde le journal cru', async () => {
    const { wrapper } = setup([], { keyring: KEYRING, groupOps: new Map([[GROUP, CHAIN]]) })
    const lagging: GroupView = { ...VIEW, name: 'Ancien nom' }
    const { result } = await renderHook(
      () => useGroupJournal(lagging, ME, () => new Promise<void>(() => undefined)),
      { wrapper },
    )

    await expect.poll(() => result.current.state).toBe('pending')
    await expect
      .poll(() => (result.current.state === 'pending' ? result.current.history?.length : -1))
      .toBe(6)
  })

  it('ADR 0053 décision 2, AUTH-52 : un rejugement qui attend un certificat garde le dernier journal cru', async () => {
    const carol = CHAIN[4]?.actorCertSerial ?? ''
    const { wrapper, client } = setup([], {
      keyring: KEYRING,
      groupOps: new Map([[GROUP, CHAIN.slice(0, 4)]]),
      failingSerial: carol,
    })
    const afterFour: GroupView = {
      id: GROUP,
      name: VIEW.name,
      members: [member(CHAIN[0]?.actorId ?? '', 'ADMIN'), member(CAROL, 'MEMBER')],
    }
    const { result } = await renderHook(
      () => useGroupJournal(afterFour, ME, () => Promise.resolve()),
      {
        wrapper,
      },
    )
    await expect.poll(() => result.current.state).toBe('verified')

    client.setQueryData(['group-ops', GROUP], CHAIN.slice(0, 5))

    await expect
      .poll(() => (result.current.state === 'pending' ? result.current.history?.length : -1))
      .toBe(4)
  })
})
