import { describe, expect, it } from 'vitest'
import type { MessageStatus, MessageView } from '@/entities/message'
import { receiptsDue } from './receiptRules'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'

let seq = 0
function view(status: MessageStatus, senderId: string = BOB): MessageView {
  seq += 1
  return {
    messageId: `m${String(seq)}`,
    serverSeq: seq,
    serverReceivedAt: 0,
    status,
    senderId,
    claimedSenderId: senderId,
    body: 'texte',
    signerIkPublic: null,
    payloadHash: new Uint8Array(32),
    recipientIds: [ME, BOB],
  }
}

describe('features/send-receipts : accusés dus (NR-04, ADR 0049 décision 9)', () => {
  it('NR-04 : DELIVERED pour tout message des autres à signature vérifiée, sauf rejoué ; jamais pour les siens', () => {
    const shown = (
      ['verified', 'key_changed', 'recipients_mismatch', 'gap', 'clock_skew'] as const
    ).map((status) => view(status))
    const refused = [
      view('replayed'),
      view('pending'),
      view('signature_invalid'),
      view('integrity_failed'),
      view('undecryptable'),
      view('verified', ME),
    ]

    const due = receiptsDue([...shown, ...refused], ME, null, new Set(), false)

    expect(due).toEqual(shown.map((message) => ({ kind: 1, message })))
  })

  it('NR-04 : READ, en plus, jusqu’au pointeur seulement, et seulement si la lecture est permise', () => {
    const first = view('verified')
    const second = view('verified')

    expect(receiptsDue([first, second], ME, first.serverSeq, new Set(), true)).toEqual([
      { kind: 1, message: first },
      { kind: 2, message: first },
      { kind: 1, message: second },
    ])
    expect(receiptsDue([first], ME, first.serverSeq, new Set(), false)).toEqual([
      { kind: 1, message: first },
    ])
  })

  it('NR-04 : un accusé déjà envoyé ne l’est pas deux fois', () => {
    const message = view('verified')

    expect(
      receiptsDue(
        [message],
        ME,
        message.serverSeq,
        new Set([`1:${message.messageId}`, `2:${message.messageId}`]),
        true,
      ),
    ).toEqual([])
  })
})
