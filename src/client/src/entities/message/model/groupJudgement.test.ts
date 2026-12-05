import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ServedGroupOp } from '@/shared/crypto'
import { judgeJournal } from './groupJudgement'
import type { GroupOpTrust } from './groupTrust'

type Json = Record<string, unknown>

const document = JSON.parse(
  readFileSync(new URL('../../../../../protocol/vectors/group-ops.json', import.meta.url), 'utf8'),
) as { conversationId: string; chain: { fields: Json; signature: string; opHash: string }[] }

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
const OWNER = '0192f7a1-ffff-7000-8000-0000000ca201'

const trusting =
  (verdicts: ReadonlyMap<number, GroupOpTrust> = new Map()) =>
  (op: ServedGroupOp) =>
    Promise.resolve(verdicts.get(op.seq) ?? 'trusted')

const head = (seq: number, opHash: string) => ({
  ownerId: OWNER,
  conversationId: GROUP,
  seq,
  opHash,
})

describe('entities/message : jugement d’un journal de groupe (GRP-12, GRP-13, ADR 0053 décision 1)', () => {
  it('GRP-12 : une chaîne crue rend l’état après chaque opération', async () => {
    const judged = await judgeJournal({ trust: trusting(), conversationId: GROUP }, CHAIN)

    expect(judged.kind).toBe('trusted')
    expect(judged.kind === 'trusted' && judged.history).toHaveLength(6)
  })

  it('GRP-13 : une opération non crue rend le journal compromis ; une clé changée, en attente de son acceptation', async () => {
    await expect(
      judgeJournal({ trust: trusting(new Map([[2, 'untrusted']])), conversationId: GROUP }, CHAIN),
    ).resolves.toEqual({ kind: 'compromised', reason: 'signature' })
    await expect(
      judgeJournal(
        { trust: trusting(new Map([[2, 'key_changed']])), conversationId: GROUP },
        CHAIN,
      ),
    ).resolves.toEqual({ kind: 'key_changed', userId: CHAIN[1]?.actorId.toLowerCase() })
  })

  it('GRP-13 : un chaînage cassé rend le journal compromis', async () => {
    const broken = CHAIN.map((op) => (op.seq === 3 ? { ...op, prevHash: 'A'.repeat(43) } : op))

    await expect(
      judgeJournal({ trust: trusting(), conversationId: GROUP }, broken),
    ).resolves.toEqual({
      kind: 'compromised',
      reason: 'chain',
    })
  })

  it('ADR 0053 décision 1 : un journal qui contient la tête retenue est cru ; un autre, ou un plus court, est cassé', async () => {
    const retained = document.chain[2]?.opHash ?? ''

    await expect(
      judgeJournal({ trust: trusting(), conversationId: GROUP, head: head(3, retained) }, CHAIN),
    ).resolves.toMatchObject({ kind: 'trusted' })
    await expect(
      judgeJournal(
        { trust: trusting(), conversationId: GROUP, head: head(3, 'B'.repeat(43)) },
        CHAIN,
      ),
    ).resolves.toEqual({ kind: 'compromised', reason: 'chain' })
    await expect(
      judgeJournal({ trust: trusting(), conversationId: GROUP, head: head(9, retained) }, CHAIN),
    ).resolves.toEqual({ kind: 'compromised', reason: 'chain' })
  })

  it('ADR 0053 décision 1 : un journal qui a perdu la tête retenue est cassé avant toute confiance, sans rien juger de ses clés', async () => {
    const judged: number[] = []
    const trust = (op: ServedGroupOp) => {
      judged.push(op.seq)
      return Promise.resolve<GroupOpTrust>(op.seq === 2 ? 'key_changed' : 'trusted')
    }

    await expect(
      judgeJournal({ trust, conversationId: GROUP, head: head(6, 'B'.repeat(43)) }, CHAIN),
    ).resolves.toEqual({ kind: 'compromised', reason: 'chain' })
    expect(judged).toEqual([])
  })
})
