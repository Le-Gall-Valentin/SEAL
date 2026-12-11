import { describe, expect, it } from 'vitest'
import {
  clockLabel,
  dayLabel,
  gapBounds,
  listTime,
  readUpTo,
  sealOf,
  threadItems,
  sealDateLabel,
} from './thread'
import type { MessageView } from './verifyIncoming'

const ME = '0192f7a1-0000-7000-8000-00000000000a'
const CAMILLE = '0192f7a1-0000-7000-8000-00000000000c'
const LEA = '0192f7a1-0000-7000-8000-00000000000e'

/** Lundi 30 novembre 2026, 14 h, heure locale. */
const NOW = new Date(2026, 10, 30, 14, 0).getTime()
const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 10, day, hour, minute).getTime()

let seq = 0
function view(senderId: string | null, receivedAt: number, overrides: Partial<MessageView> = {}) {
  seq += 1
  return {
    messageId: `m${String(seq)}`,
    serverSeq: seq,
    serverReceivedAt: receivedAt,
    status: 'verified',
    senderId,
    claimedSenderId: senderId,
    body: 'texte',
    signerIkPublic: null,
    payloadHash: null,
    recipientIds: null,
    ...overrides,
  } satisfies MessageView
}

describe('entities/message : règles d’affichage du fil (CNV-05, 7.7, maquette Conv-Ordinateur)', () => {
  it('CNV-05 : l’heure d’un message, « 13 h 02 », « 9 h 25 », à l’heure locale', () => {
    expect(clockLabel(at(30, 13, 2))).toBe('13 h 02')
    expect(clockLabel(at(30, 9, 25))).toBe('9 h 25')
    expect(clockLabel(at(30, 0, 5))).toBe('0 h 05')
  })

  it('CNV-05 : séparateurs « Aujourd’hui », « Hier », puis le jour en toutes lettres ; l’année si elle diffère', () => {
    expect(dayLabel(at(30, 0, 1), NOW)).toBe('Aujourd’hui')
    expect(dayLabel(at(29, 23, 59), NOW)).toBe('Hier')
    expect(dayLabel(at(23, 13, 2), NOW)).toBe('lundi 23 novembre')
    expect(dayLabel(new Date(2025, 11, 31, 10, 0).getTime(), NOW)).toBe('mercredi 31 décembre 2025')
  })

  it('CNV-04 : heure de la liste, « 25 min » sous une heure, l’heure le jour même, « Hier », le jour abrégé dans la semaine, puis la date', () => {
    expect(listTime(NOW - 25 * 60_000, NOW)).toBe('25 min')
    expect(listTime(NOW - 10_000, NOW)).toBe('1 min')
    expect(listTime(at(30, 9, 25), NOW)).toBe('9 h 25')
    expect(listTime(at(29, 22, 0), NOW)).toBe('Hier')
    expect(listTime(at(29, 13, 30), NOW)).toBe('Hier')
    expect(listTime(at(29, 14, 0) - 1, NOW)).toBe('Hier')
    expect(listTime(at(24, 10, 0), NOW)).toBe('mar.')
    expect(listTime(at(23, 10, 0), NOW)).toBe('23 nov.')
    expect(listTime(new Date(2025, 10, 23).getTime(), NOW)).toBe('23 nov. 2025')
  })

  it('CNV-04 : une date à venir (horloge du serveur en avance) se lit comme maintenant', () => {
    expect(listTime(NOW + 60_000, NOW)).toBe('1 min')
  })

  it('7.7, ADR 0048 (décision 10) : le sceau de chaque état', () => {
    expect(sealOf('verified')).toBe('verifie')
    expect(sealOf('pending')).toBe('attente')
    expect(sealOf('key_changed')).toBe('modifiee')
    for (const status of ['replayed', 'gap', 'clock_skew', 'recipients_mismatch'] as const) {
      expect(sealOf(status)).toBe('verifie')
    }
    expect(sealOf('signature_invalid')).toBe('echec')
    expect(sealOf('integrity_failed')).toBe('echec')
    expect(sealOf('undecryptable')).toBeNull()
  })

  it('CNV-05 : séparateur de jour, puis groupes de messages consécutifs du même émetteur ; les siens à part', () => {
    const messages = [
      view(LEA, at(29, 17, 48)),
      view(CAMILLE, at(30, 13, 2)),
      view(CAMILLE, at(30, 13, 3)),
      view(ME, at(30, 13, 4)),
      view(ME, at(30, 13, 5)),
      view(CAMILLE, at(30, 13, 52)),
    ]

    const items = threadItems(messages, ME, NOW)

    expect(items.map((item) => (item.kind === 'day' ? item.label : item.kind))).toEqual([
      'Hier',
      'group',
      'Aujourd’hui',
      'group',
      'group',
      'group',
    ])
    const groups = items.filter((item) => item.kind === 'group')
    expect(groups.map((group) => [group.senderId, group.mine, group.messages.length])).toEqual([
      [LEA, false, 1],
      [CAMILLE, false, 2],
      [ME, true, 2],
      [CAMILLE, false, 1],
    ])
  })

  it('7.7 : un message hors de « verified » forme son propre groupe ; un message sans auteur vérifié n’est pas le sien', () => {
    const messages = [
      view(CAMILLE, at(30, 13, 2)),
      view(CAMILLE, at(30, 13, 3), { status: 'key_changed' }),
      view(CAMILLE, at(30, 13, 4)),
      view(null, at(30, 13, 5), { status: 'signature_invalid', body: null, claimedSenderId: ME }),
      view(null, at(30, 13, 6), { status: 'pending', body: null }),
    ]

    const groups = threadItems(messages, ME, NOW).filter((item) => item.kind === 'group')

    expect(groups.map((group) => group.messages.length)).toEqual([1, 1, 1, 1, 1])
    expect(groups.map((group) => group.mine)).toEqual([false, false, false, false, false])
  })

  it('7.7 (gap), maquette Etats-Securite : le trou va du message précédent du même émetteur à celui-ci', () => {
    const before = view(LEA, at(30, 12, 31))
    const other = view(CAMILLE, at(30, 12, 35))
    const after = view(LEA, at(30, 12, 40), { status: 'gap' })

    expect(gapBounds([before, other, after], after)).toEqual({
      from: at(30, 12, 31),
      to: at(30, 12, 40),
    })
    expect(gapBounds([after], after)).toBeNull()
  })

  it('CNV-08 : le pointeur va jusqu’au dernier message jugé, et s’arrête avant le premier en attente', () => {
    expect(readUpTo([])).toBeNull()
    expect(readUpTo([view(LEA, at(30, 9, 0)), view(LEA, at(30, 9, 1))])).toBe(seq)
    const judged = view(LEA, at(30, 9, 2))
    const waiting = view(null, at(30, 9, 3), { status: 'pending', body: null })
    const after = view(LEA, at(30, 9, 4))
    expect(readUpTo([judged, waiting, after])).toBe(judged.serverSeq)
    expect(readUpTo([waiting])).toBeNull()
  })

  it('7.7 étape 2 : un messageId rejoué par le serveur ne donne pas deux clés de rendu identiques', () => {
    const first = view(LEA, at(30, 9, 0), { messageId: 'rejoue' })
    const pending = view(null, at(30, 9, 1), { messageId: 'rejoue', status: 'pending', body: null })

    const keys = threadItems([first, pending], ME, NOW).map((item) => item.key)

    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('entities/message : date de la carte du sceau (maquette Signes, NR-03)', () => {
  it('Maquette Signes : « 5 nov. 2026 · 13:02:41 », à l’heure locale, à la seconde', () => {
    expect(sealDateLabel(new Date(2026, 10, 5, 13, 2, 41).getTime())).toBe('5 nov. 2026 · 13:02:41')
    expect(sealDateLabel(new Date(2026, 6, 1, 9, 5, 7).getTime())).toBe('1 juil. 2026 · 09:05:07')
    expect(sealDateLabel(new Date(2027, 4, 31, 0, 0, 0).getTime())).toBe('31 mai 2027 · 00:00:00')
  })
})

describe('entities/message : langue et format de l’heure (ACC-05, ADR 0056)', () => {
  const EN_24 = { language: 'en', timeFormat: 'h24' } as const
  const FR_12 = { language: 'fr', timeFormat: 'h12' } as const
  const EN_12 = { language: 'en', timeFormat: 'h12' } as const

  it('ACC-05 : 24 h en anglais « 13:02 », 12 h « 2:32 PM » dans les deux langues', () => {
    expect(clockLabel(at(30, 13, 2), EN_24)).toBe('13:02')
    // Même forme que la date du sceau, « 09:25:41 » : deux chiffres pour l'heure (ACC-05).
    expect(clockLabel(at(30, 9, 25), EN_24)).toBe('09:25')
    expect(clockLabel(at(30, 14, 32), FR_12)).toBe('2:32 PM')
    expect(clockLabel(at(30, 0, 5), EN_12)).toBe('12:05 AM')
    expect(clockLabel(at(30, 12, 0), EN_12)).toBe('12:00 PM')
  })

  it('ACC-05 : séparateurs de jour et heures de la liste en anglais', () => {
    expect(dayLabel(at(30, 0, 1), NOW, EN_24)).toBe('Today')
    expect(dayLabel(at(29, 23, 59), NOW, EN_24)).toBe('Yesterday')
    expect(dayLabel(at(23, 13, 2), NOW, EN_24)).toBe('Monday, November 23')
    expect(listTime(at(29, 9, 0), NOW, EN_24)).toBe('Yesterday')
    expect(listTime(at(30, 9, 25), NOW, EN_12)).toBe('9:25 AM')
  })

  it('ACC-05 : date du sceau en anglais et en 12 h', () => {
    expect(sealDateLabel(new Date(2026, 10, 5, 13, 2, 41).getTime(), EN_24)).toBe(
      'Nov 5, 2026 · 13:02:41',
    )
    expect(sealDateLabel(new Date(2026, 10, 5, 13, 2, 41).getTime(), FR_12)).toBe(
      '5 nov. 2026 · 1:02:41 PM',
    )
  })
})
