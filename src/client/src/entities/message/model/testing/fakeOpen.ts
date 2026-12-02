import type { OpenedMessage } from '@/shared/crypto'

// Doublure de l'ouverture des enveloppes (CDC 7.7) pour les tests du moteur : la cryptographie est éprouvée dans
// shared/crypto ; ici, l'enveloppe factice dit ce que l'ouverture rend. Aucun import de shared/crypto à l'exécution :
// ce module sert dans le vi.mock de shared/crypto.

export const ME = '0192f7a1-0000-7000-8000-0000000000a1'
export const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
export const CAROL = '0192f7a1-0000-7000-8000-0000000000c1'
export const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
export const RECEIVED = 1_764_400_000_000
export const BOB_IK = new Uint8Array(32).fill(7)

export interface Fake {
  readonly senderSeq: number
  readonly recipientIds?: readonly string[]
  readonly ik?: Uint8Array
  readonly conversationId?: string
  readonly senderId?: string
}

/** Nombre d'ouvertures, pour vérifier qu'un message ne s'ouvre qu'une fois. */
export const openings = { count: 0 }

export function fakeOpenMessage(
  _store: unknown,
  _keyring: unknown,
  envelope: { fake: Fake },
): Promise<OpenedMessage> {
  openings.count += 1
  return Promise.resolve({
    status: 'verified',
    message: {
      v: 1,
      suite: 'SEAL1-X25519-A256GCM-ED25519',
      messageId: 'm',
      conversationId: envelope.fake.conversationId ?? CONV,
      senderId: envelope.fake.senderId ?? BOB,
      senderCertSerial: new Uint8Array(16).fill(1),
      conversationType: 2,
      sentAt: RECEIVED,
      senderSeq: envelope.fake.senderSeq,
      groupSeq: 0,
      salt: new Uint8Array(16),
      recipientIds: [...(envelope.fake.recipientIds ?? [ME, BOB])],
      contentType: 'text/plain',
      body: `texte secret ${String(envelope.fake.senderSeq)}`,
      senderIkPublic: Uint8Array.from(envelope.fake.ik ?? BOB_IK),
      signedPayload: new Uint8Array(1),
      signature: new Uint8Array(64),
      payloadHash: new Uint8Array(32),
    },
  })
}
