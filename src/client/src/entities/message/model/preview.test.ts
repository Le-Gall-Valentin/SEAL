import { describe, expect, it } from 'vitest'
import type { MessageStatus } from './receptionRules'
import { previewOf } from './preview'
import type { MessageView } from './verifyIncoming'

const ME = '0192f7a1-0000-7000-8000-00000000000a'
const CAMILLE = '0192f7a1-0000-7000-8000-00000000000c'
const names = new Map([[CAMILLE, 'Camille']])
const firstNameOf = (userId: string) => names.get(userId)

function view(status: MessageStatus, senderId: string | null, body: string | null): MessageView {
  return {
    messageId: 'm',
    serverSeq: 1,
    serverReceivedAt: 0,
    status,
    senderId,
    claimedSenderId: senderId,
    body,
    signerIkPublic: null,
    payloadHash: null,
    recipientIds: null,
  }
}

describe('entities/message : aperçu de la liste (CNV-04, ADR 0048 décision 6)', () => {
  it('CNV-04 : son propre message, « Vous : » ; dans un groupe, le prénom de l’auteur ; en directe, le texte seul', () => {
    expect(previewOf(view('verified', ME, 'Avec plaisir.'), ME, true, firstNameOf)).toEqual({
      kind: 'mine',
      text: 'Avec plaisir.',
      warning: false,
    })
    expect(previewOf(view('verified', CAMILLE, 'Rappel'), ME, true, firstNameOf)).toEqual({
      kind: 'theirs',
      name: 'Camille',
      text: 'Rappel',
      warning: false,
    })
    expect(previewOf(view('verified', CAMILLE, 'Rappel'), ME, false, firstNameOf)).toEqual({
      kind: 'theirs',
      name: null,
      text: 'Rappel',
      warning: false,
    })
  })

  it('CNV-04 : un auteur absent des membres (ancien membre) n’a pas de prénom', () => {
    const someone = '0192f7a1-0000-7000-8000-0000000000ff'
    expect(previewOf(view('gap', someone, 'Et prends ta tuque.'), ME, true, firstNameOf)).toEqual({
      kind: 'theirs',
      name: null,
      text: 'Et prends ta tuque.',
      warning: true,
    })
  })

  it.each(['replayed', 'gap', 'clock_skew', 'recipients_mismatch'] as const)(
    '7.7 : une anomalie (%s) garde son texte, sous l’avertissement ambre',
    (status) => {
      expect(previewOf(view(status, ME, 'texte'), ME, true, firstNameOf)).toEqual({
        kind: 'mine',
        text: 'texte',
        warning: true,
      })
    },
  )

  it.each([
    'pending',
    'key_changed',
    'signature_invalid',
    'integrity_failed',
    'undecryptable',
  ] as const)('7.7, échec fermé : %s s’annonce par son état, sans texte', (status) => {
    const preview = previewOf(view(status, CAMILLE, 'SECRET'), ME, true, firstNameOf)

    expect(preview).toEqual({ kind: 'state', state: status })
    expect(JSON.stringify(preview)).not.toContain('SECRET')
  })
})
