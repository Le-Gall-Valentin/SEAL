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
  /** NR-03 : le jeton du message est faux. */
  readonly forgedToken?: boolean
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

/**
 * Doublure de verifyTimestampToken (NR-03) : le jeton factice dit s'il est bon. Un jeton absent ou marqué `forged` est
 * refusé, comme un jeton faux ; tout autre passe (sa cryptographie est éprouvée dans shared/crypto).
 */
export function fakeVerifyTimestampToken(token: unknown): Promise<boolean> {
  return Promise.resolve(
    typeof token === 'object' && token !== null && (token as { forged?: boolean }).forged !== true,
  )
}

/** Doublure de verifyCrl (KEY-13) : la liste servie, crue telle quelle (sa signature est éprouvée dans shared/crypto). */
export function fakeVerifyCrl(served: {
  readonly issuedAt: number
  readonly nextUpdate: number
  readonly revoked: readonly { readonly serial: string; readonly revokedAt: number }[]
}): Promise<{
  readonly issuedAt: number
  readonly nextUpdate: number
  revokedAt(serial: string): number | undefined
}> {
  return Promise.resolve({
    issuedAt: served.issuedAt,
    nextUpdate: served.nextUpdate,
    revokedAt: (serial: string) =>
      served.revoked.find((entry) => entry.serial === serial)?.revokedAt,
  })
}

/** Doublure de verifyReceiptFrom (NR-04) : un accusé de signature « forged » est refusé, tout autre accepté. */
/** NR-04 : la clé de Bob qui signe ses accusés factices, ou rien pour la signature « forged ». */
export const BOB_RECEIPT_KEY = {
  certSerial: new Uint8Array(16),
  ikPublic: new Uint8Array(32).fill(0x0b),
}

export function fakeVerifyReceiptFrom(
  _store: unknown,
  receipt: { readonly signature: string },
): Promise<typeof BOB_RECEIPT_KEY | null> {
  return Promise.resolve(receipt.signature === 'forged' ? null : BOB_RECEIPT_KEY)
}

/** GRP-13 : un compte qu'aucune opération signée n'a fait entrer ; la signature factice ne le couvre jamais. */
export const PHANTOM = '0192f7a1-ffff-7000-8000-0000000ca202'

/**
 * GRP-12 : la vérification d'une opération de groupe, factice : une signature `forged`, ou une opération qui vise
 * {@link PHANTOM} (contenu changé sous une signature d'origine), est refusée.
 */
export function fakeVerifyGroupOpFrom(
  _store: unknown,
  op: { readonly signature: string; readonly targets: readonly string[]; readonly at: number },
  signer?: { readonly revokedAt: number | null },
): Promise<typeof BOB_RECEIPT_KEY | null> {
  // KEY-14 : comme la vraie vérification, un certificat révoqué à `at` ou avant ne vaut plus.
  const revoked =
    signer?.revokedAt !== undefined && signer.revokedAt !== null && signer.revokedAt <= op.at
  return Promise.resolve(
    revoked || op.signature === 'forged' || op.targets.includes(PHANTOM) ? null : BOB_RECEIPT_KEY,
  )
}
