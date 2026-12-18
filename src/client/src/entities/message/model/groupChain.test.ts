import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type ServedGroupOp, servedGroupOpHash } from '@/shared/crypto'
import { applyGroupOp, departureOf, GroupChainError, replayGroup } from './groupChain'

type Json = Record<string, unknown>

const document = JSON.parse(
  readFileSync(new URL('../../../../../protocol/vectors/group-ops.json', import.meta.url), 'utf8'),
) as { chain: Json[]; forgeries: Json[] }

function served(fields: Json, signature: string): ServedGroupOp {
  return {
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
  }
}

const chain = document.chain.map((vector) =>
  served(vector.fields as Json, vector.signature as string),
)

describe('GRP-12 : chaîne d’opérations de groupe (CDC 8.2, ADR 0051)', () => {
  it('GRP-12 : chaque état des vecteurs (membres et arrivées, administrateur, nom, seq, opHash) est retrouvé', async () => {
    const states = await replayGroup(chain, chain[0]?.conversationId ?? '')

    document.chain.forEach((vector, index) => {
      const expected = vector.state as {
        members: { userId: string; arrivalSeq: string }[]
        admin: string
        name: string
        seq: string
        opHash: string
      }
      const state = states[index]
      expect(state && Object.fromEntries(state.arrivals)).toEqual(
        Object.fromEntries(expected.members.map((m) => [m.userId, Number(m.arrivalSeq)])),
      )
      expect(state?.admin).toBe(expected.admin)
      expect(state?.name).toBe(expected.name)
      expect(state?.seq).toBe(Number(expected.seq))
      expect(state?.opHash).toBe(expected.opHash)
    })
  })

  it.each(
    document.forgeries
      .filter((forgery) => forgery.rejectedBy !== 'signature')
      .map((forgery) => [forgery.name as string, forgery] as const),
  )('GRP-13 : %s est refusée pour la bonne raison', async (_name, forgery) => {
    const replaces = forgery.replaces as number
    const before =
      replaces === 1
        ? null
        : ((await replayGroup(chain.slice(0, replaces - 1), chain[0]?.conversationId ?? '')).at(
            -1,
          ) ?? null)

    const refused = await applyGroupOp(
      before,
      served(forgery.fields as Json, forgery.signature as string),
    ).catch((error: unknown) => error)

    expect(refused).toBeInstanceOf(GroupChainError)
    expect((refused as GroupChainError).fault).toBe(forgery.rejectedBy)
  })

  it('ADR 0061 (décision 7), CNV-07 : le journal dit si un ancien membre est parti ou a été retiré', async () => {
    const states = await replayGroup(chain, chain[0]?.conversationId ?? '')
    const removedId = chain[3]?.targets[0] ?? ''
    const leaverId = chain[5]?.actorId ?? ''

    // Opération 4 : REMOVE ; opération 5 : le retiré revient ; opération 6 : LEAVE de l'administrateur.
    expect(departureOf(states.slice(0, 4), removedId)).toBe('removed')
    expect(departureOf(states, removedId)).toBeNull()
    expect(departureOf(states, leaverId)).toBe('left')
    expect(departureOf([], leaverId)).toBeNull()
  })

  it('GRP-12 : une chaîne vide, ou qui ne commence pas par CREATE, ne fonde aucun groupe', async () => {
    const id = chain[0]?.conversationId ?? ''
    await expect(replayGroup([], id)).rejects.toBeInstanceOf(GroupChainError)
    await expect(replayGroup(chain.slice(1), id)).rejects.toBeInstanceOf(GroupChainError)
  })

  it('GRP-13 : le journal valide d’un autre groupe, servi pour celui-ci, est refusé', async () => {
    await expect(replayGroup(chain, '0192f7a1-ffff-7000-8000-00000000c0c1')).rejects.toMatchObject({
      fault: 'chain',
    })
  })

  it('GRP-12 : une opération d’une autre conversation casse la chaîne', async () => {
    const [create] = await replayGroup(chain.slice(0, 1), chain[0]?.conversationId ?? '')
    const other = {
      ...chain[1],
      conversationId: '0192f7a1-ffff-7000-8000-00000000c0c1',
    } as ServedGroupOp

    await expect(applyGroupOp(create ?? null, other)).rejects.toMatchObject({ fault: 'chain' })
  })

  it('ADR 0052 décision 2 : un `at` qui recule de plus de 10 minutes sur l’opération précédente casse la chaîne', async () => {
    const [create, add] = chain
    const conversation = create?.conversationId ?? ''
    const at = (offset: number) =>
      [create, { ...add, at: (create?.at ?? 0) - offset }] as ServedGroupOp[]

    await expect(replayGroup(at(600_000), conversation)).resolves.toHaveLength(2)
    await expect(replayGroup(at(600_001), conversation)).rejects.toMatchObject({ fault: 'chain' })
  })

  it('ADR 0053 décision 1 : CREATE est daté à 10 minutes au plus de l’identifiant UUIDv7 du groupe', async () => {
    const [create] = chain
    const conversation = create?.conversationId ?? ''
    const dated = (offset: number) =>
      [{ ...create, at: (create?.at ?? 0) + offset }] as ServedGroupOp[]

    await expect(replayGroup(dated(600_000), conversation)).resolves.toHaveLength(1)
    await expect(replayGroup(dated(-600_000), conversation)).resolves.toHaveLength(1)
    await expect(replayGroup(dated(600_001), conversation)).rejects.toMatchObject({
      fault: 'chain',
    })
    await expect(replayGroup(dated(-600_001), conversation)).rejects.toMatchObject({
      fault: 'chain',
    })
  })

  it('ADR 0053 décision 1 : aucune opération n’est antérieure à CREATE de plus de 10 minutes, même pas à pas', async () => {
    const conversation = chain[0]?.conversationId ?? ''
    const createdAt = chain[0]?.at ?? 0
    // Chaque pas recule de 9 minutes : la règle des 10 minutes entre voisines laisserait passer. Les prevHash sont
    // recalculés, pour que seule la date fasse refuser la chaîne.
    const drifting: ServedGroupOp[] = []
    for (const [index, op] of chain.slice(0, 3).entries()) {
      const previous = drifting.at(-1)
      drifting.push({
        ...op,
        at: createdAt - index * 540_000,
        prevHash: previous === undefined ? op.prevHash : await servedGroupOpHash(previous),
      })
    }
    await expect(replayGroup(drifting.slice(0, 2), conversation)).resolves.toHaveLength(2)

    await expect(replayGroup(drifting, conversation)).rejects.toMatchObject({ fault: 'chain' })
  })
})
