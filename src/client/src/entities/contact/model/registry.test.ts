import { describe, expect, it } from 'vitest'
import type { ContactEntry } from '@/shared/crypto'
import { accept, judgeHistoric, markVerified, observe, sendBlocked } from './registry'

const OWNER = '0192f7a1-ffff-7000-8000-00000000a11c'
const USER = '0192f7a1-ffff-7000-8000-000000000b0b'
const NOW = 1_764_400_000_000
const key = (serial: number, ik: number, notBefore = NOW) => ({
  certSerial: new Uint8Array(16).fill(serial),
  ikPublic: new Uint8Array(32).fill(ik),
  notBefore,
})

function known(verifiedAt: number | null = null): ContactEntry {
  return { ...observe(OWNER, USER, undefined, key(1, 1), NOW).entry, verifiedAt }
}

describe('entities/contact : registre des contacts (KEY-50, KEY-51)', () => {
  it('KEY-50 : un premier contact s’enregistre, en confiance au premier usage', () => {
    expect(observe(OWNER, USER, undefined, key(1, 1), NOW)).toEqual({
      entry: {
        ownerId: OWNER,
        userId: USER,
        ...key(1, 1),
        firstSeenAt: NOW,
        verifiedAt: null,
        pending: null,
        formerIkPublics: [],
      },
      verdict: 'first',
    })
  })

  it('KEY-33, KEY-50 : même IK sous un nouveau certificat (réémission) → connue, numéro de série suivi', () => {
    const result = observe(OWNER, USER, known(), key(2, 1), NOW + 1)

    expect(result.verdict).toBe('known')
    expect(result.entry.certSerial).toEqual(key(2, 1).certSerial)
    expect(result.entry.firstSeenAt).toBe(NOW)
  })

  it('KEY-51 : une autre IK attend l’acceptation, sans toucher à l’IK acceptée', () => {
    const result = observe(OWNER, USER, known(), key(3, 9), NOW + 5)

    expect(result.verdict).toBe('changed')
    expect(result.entry.ikPublic).toEqual(key(1, 1).ikPublic)
    expect(result.entry.pending).toEqual({ ...key(3, 9), seenAt: NOW + 5 })
  })

  it('KEY-51 : la même nouvelle IK revue garde sa première observation', () => {
    const first = observe(OWNER, USER, known(), key(3, 9), NOW + 5).entry

    expect(observe(OWNER, USER, first, key(4, 9, NOW + 1), NOW + 9).entry.pending).toEqual({
      ...key(4, 9, NOW + 1),
      seenAt: NOW + 5,
    })
  })

  it('KEY-51 : un message signé par l’IK acceptée reste connu pendant qu’une nouvelle attend', () => {
    const waiting = observe(OWNER, USER, known(), key(3, 9), NOW + 5).entry

    expect(observe(OWNER, USER, waiting, key(1, 1), NOW + 6)).toEqual({
      entry: waiting,
      verdict: 'known',
    })
  })

  it('KEY-51 : accepter adopte la nouvelle IK et remet la vérification à faire', () => {
    const waiting = observe(OWNER, USER, known(NOW + 1), key(3, 9), NOW + 5).entry

    expect(accept(waiting, key(9, 1).ikPublic)).toBe(waiting)
    expect(accept(waiting, key(3, 9).ikPublic)).toEqual({
      ownerId: OWNER,
      userId: USER,
      ...key(3, 9),
      firstSeenAt: NOW,
      verifiedAt: null,
      pending: null,
      formerIkPublics: [key(1, 1).ikPublic],
    })
    expect(accept(known(), key(3, 9).ikPublic)).toEqual(known())
  })

  it('KEY-51 : l’envoi n’est bloqué que pour un contact vérifié dont la clé a changé', () => {
    expect(sendBlocked(undefined)).toBe(false)
    expect(sendBlocked(known())).toBe(false)
    expect(sendBlocked(observe(OWNER, USER, known(), key(3, 9), NOW).entry)).toBe(false)
    expect(sendBlocked(known(NOW))).toBe(false)
    expect(sendBlocked(observe(OWNER, USER, known(NOW), key(3, 9), NOW).entry)).toBe(true)
  })

  it('KEY-34, KEY-51 : une clé acceptée auparavant n’est connue que sous un certificat révoqué (historique d’avant une réinitialisation)', () => {
    const adopted = accept(
      observe(OWNER, USER, known(), key(3, 9), NOW + 5).entry,
      key(3, 9).ikPublic,
    )

    expect(observe(OWNER, USER, adopted, key(1, 1), NOW + 9, true)).toEqual({
      entry: adopted,
      verdict: 'known',
    })
    expect(observe(OWNER, USER, adopted, key(1, 1), NOW + 9).verdict).toBe('changed')
  })

  it('ADR 0052 décision 2 : sous un certificat révoqué depuis, un contact inconnu est un premier contact', () => {
    expect(judgeHistoric(undefined, key(1, 1), NOW)).toBe('first')
  })

  it('ADR 0052 décision 2 : l’IK acceptée ou acceptée auparavant est connue', () => {
    const adopted = accept(
      observe(OWNER, USER, known(), key(3, 9), NOW + 5).entry,
      key(3, 9).ikPublic,
    )

    expect(judgeHistoric(adopted, key(3, 9), NOW - 1)).toBe('known')
    expect(judgeHistoric(adopted, key(1, 1), NOW - 1)).toBe('known')
  })

  it('ADR 0052 décision 2 : une IK jamais vue d’un contact rencontré après `at` est acceptée ; rencontré avant, elle a changé', () => {
    expect(judgeHistoric(known(), key(2, 5), NOW - 1)).toBe('known')
    expect(judgeHistoric(known(), key(2, 5), NOW)).toBe('changed')
    expect(judgeHistoric(known(), key(2, 5), NOW + 1)).toBe('changed')
  })
})

describe('ADR 0049 (décision 3), ADR 0054 (décision 9) : attente du certificat le plus récent', () => {
  const waiting = () => observe(OWNER, USER, known(), key(3, 9, NOW + 100), NOW + 5).entry

  it('KEY-51 : une clé d’un certificat plus ancien que l’attente ne la remplace pas et rend changed', () => {
    const result = observe(OWNER, USER, waiting(), key(4, 7, NOW + 50), NOW + 9)

    expect(result.verdict).toBe('changed')
    expect(result.entry).toEqual(waiting())
  })

  it('KEY-51 : une clé d’un certificat plus récent que l’attente la remplace', () => {
    const result = observe(OWNER, USER, waiting(), key(4, 7, NOW + 200), NOW + 9)

    expect(result.verdict).toBe('changed')
    expect(result.entry.pending).toEqual({ ...key(4, 7, NOW + 200), seenAt: NOW + 9 })
  })

  it('KEY-51, A08 : une clé d’un certificat antidaté, plus ancien que celui de l’IK acceptée, attend quand même et bloque l’envoi', () => {
    const result = observe(OWNER, USER, known(NOW), key(4, 7, NOW - 1), NOW + 9)

    expect(result.verdict).toBe('changed')
    expect(result.entry.pending).toEqual({ ...key(4, 7, NOW - 1), seenAt: NOW + 9 })
    expect(sendBlocked(result.entry)).toBe(true)
  })

  it('KEY-33 : un ancien certificat de l’IK acceptée ne fait pas reculer son numéro de série', () => {
    const reissued = observe(OWNER, USER, known(), key(2, 1, NOW + 100), NOW + 5).entry

    expect(observe(OWNER, USER, reissued, key(1, 1, NOW), NOW + 9)).toEqual({
      entry: reissued,
      verdict: 'known',
    })
  })

  it('KEY-51 : l’attente revue sous un certificat plus récent suit son numéro de série', () => {
    const result = observe(OWNER, USER, waiting(), key(5, 9, NOW + 300), NOW + 9)

    expect(result.entry.pending).toEqual({ ...key(5, 9, NOW + 300), seenAt: NOW + 5 })
  })
})

describe('KEY-52, ADR 0054 (décision 9) : marquer comme vérifiée', () => {
  it('KEY-52 : l’IK acceptée montrée devient vérifiée', () => {
    expect(markVerified(known(), key(1, 1).ikPublic, NOW + 7)).toEqual(known(NOW + 7))
  })

  it('KEY-51, KEY-52 : la clé en attente montrée est adoptée, puis vérifiée', () => {
    const waiting = observe(OWNER, USER, known(), key(3, 9, NOW + 100), NOW + 5).entry

    expect(markVerified(waiting, key(3, 9).ikPublic, NOW + 7)).toEqual({
      ...accept(waiting, key(3, 9).ikPublic),
      verifiedAt: NOW + 7,
    })
  })

  it('KEY-52, échec fermé : une autre clé, ou l’ancienne pendant qu’une nouvelle attend, ne vérifie rien', () => {
    const waiting = observe(OWNER, USER, known(), key(3, 9, NOW + 100), NOW + 5).entry
    const entry = known()

    expect(markVerified(entry, key(9, 9).ikPublic, NOW + 7)).toBe(entry)
    expect(markVerified(waiting, key(1, 1).ikPublic, NOW + 7)).toBe(waiting)
  })

  it('KEY-51 : après la vérification, une nouvelle clé bloque l’envoi', () => {
    const verified = markVerified(known(), key(1, 1).ikPublic, NOW + 7)

    expect(sendBlocked(verified)).toBe(false)
    expect(sendBlocked(observe(OWNER, USER, verified, key(3, 9, NOW + 100), NOW + 9).entry)).toBe(
      true,
    )
  })
})
