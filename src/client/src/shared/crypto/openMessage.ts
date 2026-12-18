/**
 * CDC 7.7, PROTOCOL.md 6.5 (ADR 0030, point 4) : ouverture et vérification d'un message reçu, en échouant fermé.
 */
import { z } from 'zod'
import { fromBase64Url } from './base64url'
import { equalBytes } from './bytes'
import { CanonicalReader } from './canonicalReader'
import { CertificateRejectedError, type ServedCertificate, verifyCertificate } from './certificate'
import { verifyEd25519 } from './ed25519'
import { openCek } from './hpke'
import { type Keyring, withSubkeyRecipient } from './keyring'
import type { KeyStore } from './keystore'
import {
  decodeSignedPayload,
  encodeMessageAad,
  encodeWrapInfo,
  type EnvelopeHeader,
  MAX_RECIPIENTS,
  kemOf,
  MESSAGE_SUITE,
  XWING_SUITE,
  MessageFormatError,
  type SignedPayloadFields,
} from './messageFormat'
import {
  AES_GCM_NONCE_BYTES,
  EK_ID_BYTES,
  SERIAL_BYTES,
  X25519_PUBLIC_KEY_BYTES,
  XWING_ENC_BYTES,
} from './protocol'

const WRAPPED_CEK_BYTES = 48
/** Étiquette AES-GCM de 128 bits : un chiffré en compte au moins 16 octets. */
const TAG_BYTES = 16
/** MSG-21 : chiffré de 24 Kio au plus, une fois décodé (ADR 0030, point 7). */
const MAX_CIPHERTEXT_BYTES = 24 * 1024

/** RFC 9562, forme canonique : 8-4-4-4-12 en minuscules (ADR 0030, point 4). */
const LOWERCASE_UUID = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)

/**
 * CDC 7.7, étape 1 : schéma de l'enveloppe, sans champ inconnu ; les octets sont relus ensuite par `sized`. Interne à
 * shared/crypto : le jeton d'horodatage (NR-03) s'en sert aussi.
 */
export const EnvelopeSchema = z.strictObject({
  v: z.literal(1),
  suite: z.union([z.literal(MESSAGE_SUITE), z.literal(XWING_SUITE)]),
  messageId: LOWERCASE_UUID,
  conversationId: LOWERCASE_UUID,
  senderId: LOWERCASE_UUID,
  senderCertSerial: z.string(),
  nonce: z.string(),
  // En base64url, 24 Kio tiennent en 32 768 caractères : rien de plus long n'est décodé.
  ciphertext: z.string().max(Math.ceil(MAX_CIPHERTEXT_BYTES / 3) * 4),
  wraps: z
    .array(
      z.strictObject({
        recipientId: LOWERCASE_UUID,
        ekId: z.string(),
        enc: z.string(),
        wrappedCek: z.string(),
      }),
    )
    .max(MAX_RECIPIENTS),
})

/** CDC 7.7 : refus de la cryptographie (ADR 0030, point 4) ; le contenu reste masqué. */
export type MessageRejection = 'undecryptable' | 'integrity_failed' | 'signature_invalid'

/** CDC 7.7 : anomalie d'un message bien signé ; son contenu est rendu, pour l'afficher sous un avertissement ambre. */
export type MessageWarning = 'recipients_mismatch'

/** Message vérifié : les champs signés, et de quoi accuser réception ou prouver (P1). */
export interface ReceivedMessage extends SignedPayloadFields {
  /** IK du certificat de l'émetteur, pour le registre des contacts (KEY-50, lot 4). */
  readonly senderIkPublic: Uint8Array<ArrayBuffer>
  readonly signedPayload: Uint8Array<ArrayBuffer>
  readonly signature: Uint8Array<ArrayBuffer>
  /** NR-04 : SHA-256 du `SignedPayload` vérifié, que signe l'accusé du lecteur (ADR 0049). */
  readonly payloadHash: Uint8Array<ArrayBuffer>
}

/**
 * Résultat de l'ouverture. Le contenu rendu n'a passé que les étapes cryptographiques : le lot 4 y ajoute les étapes 2
 * et 8 à 10 de la section 7.7, KEY-50 et la révocation avant de l'afficher.
 */
export type OpenedMessage =
  | { readonly status: 'verified' | MessageWarning; readonly message: ReceivedMessage }
  | { readonly status: MessageRejection }

export interface IncomingContext {
  /** Certificat de l'émetteur, tel que le sert le serveur. */
  readonly senderCertificate: ServedCertificate
  /** `serverReceivedAt` : le `sentAt` de l'émetteur n'est pas fiable (CDC 7.7, étape 6). */
  readonly receivedAt: number
  /** Révocation de ce certificat selon le serveur (`revokedAt`, en millisecondes), ou `null` (ADR 0043, point 10). */
  readonly senderRevokedAt: number | null
}

/** Un refus d'une étape de l'ouverture, avec son statut. */
class Rejected extends Error {
  readonly status: MessageRejection

  constructor(status: MessageRejection) {
    super(status)
    this.status = status
  }
}

export interface DecodedEnvelope {
  readonly header: EnvelopeHeader
  readonly aad: Uint8Array<ArrayBuffer>
  readonly nonce: Uint8Array<ArrayBuffer>
  readonly ciphertext: Uint8Array<ArrayBuffer>
  readonly wraps: readonly {
    readonly recipientId: string
    readonly ekId: Uint8Array<ArrayBuffer>
    readonly enc: Uint8Array<ArrayBuffer>
    readonly wrappedCek: Uint8Array<ArrayBuffer>
  }[]
}

/**
 * CDC 7.7, PROTOCOL.md 6.5 (ADR 0030, point 4) : ouvre une enveloppe reçue et vérifie, dans l'ordre et en échouant
 * fermé, l'enveloppe, sa propre encapsulation, le chiffré, le contenu signé, le certificat de l'émetteur à
 * `receivedAt`, sa signature, puis que le lecteur figure parmi les destinataires. Le contenu n'est rendu qu'aux
 * statuts `verified` et `recipients_mismatch` (signature valide, avertissement ambre) ; un refus ne lève rien. Restent
 * au lot 4, avant tout affichage : les étapes 2 et 8 à 10 de la section 7.7, KEY-50 et la révocation.
 */
export async function openMessage(
  store: KeyStore,
  keyring: Keyring,
  envelope: unknown,
  context: IncomingContext,
): Promise<OpenedMessage> {
  try {
    const decoded = decodeEnvelope(envelope)
    const plaintext = await decrypted(keyring, decoded)
    // PROTOCOL.md 6.2 : SignedPayload et sa signature sont lus en vues sur Plaintext, effacé quelle que soit l'issue ;
    // seul le message rendu au lecteur en garde une copie.
    try {
      const parts = plaintextParts(plaintext)
      const fields = signedFields(parts.signedPayload)
      try {
        checkSameHeader(fields, decoded.header)
        const certificate = await senderCertificate(store, context, decoded.header)
        if (!(await verifyEd25519(certificate.ikPublic, parts.signedPayload, parts.signature))) {
          throw new Rejected('signature_invalid')
        }
        // Attendu ici : les vues sur Plaintext ne sont effacées (finally) qu'une fois copiées.
        return await delivered(fields, certificate.ikPublic, parts, keyring)
      } catch (error) {
        // PROTOCOL.md 6.2 : sur un refus, les champs relus (sel, numéro de série) ne survivent pas.
        fields.salt.fill(0)
        fields.senderCertSerial.fill(0)
        throw error
      }
    } finally {
      plaintext.fill(0)
    }
  } catch (error) {
    if (error instanceof Rejected) {
      return { status: error.status }
    }
    throw error
  }
}

/** Le message rendu au lecteur, avec ses propres copies de SignedPayload et de la signature. */
async function delivered(
  fields: SignedPayloadFields,
  ikPublic: Uint8Array,
  parts: { readonly signedPayload: Uint8Array; readonly signature: Uint8Array },
  keyring: Keyring,
): Promise<OpenedMessage> {
  const signedPayload = Uint8Array.from(parts.signedPayload)
  const signature = Uint8Array.from(parts.signature)
  return {
    // Étape 8 : la signature est valide, mais le lecteur n'est pas destinataire (transfert subreptice).
    status: fields.recipientIds.includes(keyring.userId.toLowerCase())
      ? 'verified'
      : 'recipients_mismatch',
    message: {
      ...fields,
      senderIkPublic: Uint8Array.from(ikPublic),
      signedPayload,
      signature,
      payloadHash: new Uint8Array(await crypto.subtle.digest('SHA-256', signedPayload)),
    },
  }
}

/**
 * Étape 1 : schéma strict (aucun champ inconnu, UUID en minuscules), base64url canonique, tailles, version, suite et
 * MSG-21 (chiffré de 24 576 octets au plus, 50 encapsulations au plus, une par destinataire) ; tout écart vaut
 * `integrity_failed`. L'AAD est calculée ici : un en-tête impossible à encoder est refusé de même.
 */
export function decodeEnvelope(envelope: unknown): DecodedEnvelope {
  try {
    const parsed = EnvelopeSchema.parse(envelope)
    const header: EnvelopeHeader = {
      v: 1,
      suite: parsed.suite,
      messageId: parsed.messageId,
      conversationId: parsed.conversationId,
      senderId: parsed.senderId,
      senderCertSerial: sized(parsed.senderCertSerial, SERIAL_BYTES),
    }
    const ciphertext = fromBase64Url(parsed.ciphertext)
    // Le schéma borne déjà la chaîne à 32 768 caractères, soit 24 576 octets au plus une fois décodés (MSG-21).
    if (ciphertext.length < TAG_BYTES) {
      throw new MessageFormatError('enveloppe : chiffré plus court que son étiquette')
    }
    if (new Set(parsed.wraps.map((wrap) => wrap.recipientId)).size !== parsed.wraps.length) {
      throw new MessageFormatError('MSG-21 : une encapsulation par destinataire')
    }
    return {
      header,
      aad: encodeMessageAad(header),
      nonce: sized(parsed.nonce, AES_GCM_NONCE_BYTES),
      ciphertext,
      wraps: parsed.wraps.map((wrap) => ({
        recipientId: wrap.recipientId,
        ekId: sized(wrap.ekId, EK_ID_BYTES),
        // MSG-50 : enc a la taille de la suite de l'enveloppe, jamais celle d'une autre.
        enc: sized(
          wrap.enc,
          parsed.suite === XWING_SUITE ? XWING_ENC_BYTES : X25519_PUBLIC_KEY_BYTES,
        ),
        wrappedCek: sized(wrap.wrappedCek, WRAPPED_CEK_BYTES),
      })),
    }
  } catch {
    throw new Rejected('integrity_failed')
  }
}

/**
 * Étape 3 : la CEK du message, rouverte par la sous-clé du trousseau désignée par sa propre encapsulation ; sans
 * encapsulation ni sous-clé, ou encapsulation altérée, `undecryptable`. Interne à shared/crypto : la preuve (NR-06) la
 * réutilise, et l'appelant l'efface après usage.
 */
export async function unwrapCek(
  keyring: Keyring,
  envelope: DecodedEnvelope,
): Promise<Uint8Array<ArrayBuffer>> {
  const readerId = keyring.userId.toLowerCase()
  const wrap = envelope.wraps.find((candidate) => candidate.recipientId === readerId)
  // MSG-50 : la sous-clé désignée doit être du KEM de la suite ; une sous-clé X25519 sous la suite X-Wing n'ouvre rien.
  const index =
    wrap === undefined
      ? -1
      : keyring.subkeys.findIndex(
          (subkey) =>
            equalBytes(subkey.ekId, wrap.ekId) && subkey.kem === kemOf(envelope.header.suite),
        )
  if (wrap === undefined || index < 0) {
    throw new Rejected('undecryptable')
  }
  let cek: Uint8Array<ArrayBuffer> | undefined
  try {
    cek = await withSubkeyRecipient(keyring, index, (recipient) =>
      openCek(
        recipient,
        wrap.enc,
        wrap.wrappedCek,
        encodeWrapInfo(envelope.header, wrap.recipientId, wrap.ekId),
        envelope.aad,
      ),
    )
  } catch {
    // openCek ne lève que HpkeOpenError : autre clé, autre en-tête ou encapsulation altérée.
    throw new Rejected('undecryptable')
  }
  if (cek === undefined) {
    throw new Rejected('undecryptable')
  }
  return cek
}

/**
 * Étapes 3 et 4 : l'encapsulation pour soi, dont la sous-clé est dans le trousseau, ouverte par HPKE (sinon
 * `undecryptable`) ; puis `Plaintext` déchiffré par AES-GCM sous l'AAD (sinon `integrity_failed`).
 */
async function decrypted(
  keyring: Keyring,
  envelope: DecodedEnvelope,
): Promise<Uint8Array<ArrayBuffer>> {
  const cek = await unwrapCek(keyring, envelope)
  try {
    const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: envelope.nonce, additionalData: envelope.aad },
        key,
        envelope.ciphertext,
      ),
    )
  } catch {
    throw new Rejected('integrity_failed')
  } finally {
    cek.fill(0)
  }
}

/** `Plaintext = bytes(SignedPayload) || bytes(signature) || bytes(padding)` ; le padding est ignoré (point 7). */
function plaintextParts(plaintext: Uint8Array): {
  readonly signedPayload: Uint8Array
  readonly signature: Uint8Array
} {
  try {
    const reader = CanonicalReader.unlabelled(plaintext)
    const signedPayload = reader.bytesView()
    const signature = reader.bytesView()
    reader.bytesView()
    reader.end()
    return { signedPayload, signature }
  } catch {
    throw new Rejected('integrity_failed')
  }
}

/** Étape 5 : `SignedPayload` relu strictement. */
function signedFields(signedPayload: Uint8Array): SignedPayloadFields {
  try {
    return decodeSignedPayload(signedPayload)
  } catch {
    throw new Rejected('integrity_failed')
  }
}

/**
 * Étape 5, suite : l'en-tête signé égal à celui de l'enveloppe, suite comprise (MSG-50) : un émetteur qui signe une
 * suite et envoie sous l'autre rendrait sa preuve invérifiable (`verify_proof.py`, étape 3). La version, elle, vaut 1
 * des deux côtés : les deux décodeurs la refusent autrement.
 */
function checkSameHeader(fields: SignedPayloadFields, header: EnvelopeHeader): void {
  if (
    fields.suite !== header.suite ||
    fields.messageId !== header.messageId ||
    fields.conversationId !== header.conversationId ||
    fields.senderId !== header.senderId ||
    !equalBytes(fields.senderCertSerial, header.senderCertSerial)
  ) {
    throw new Rejected('integrity_failed')
  }
}

/** Étape 6 : certificat de l'émetteur, à son numéro de série, vérifié à `receivedAt` (sans tolérance : heure serveur). */
async function senderCertificate(
  store: KeyStore,
  context: IncomingContext,
  header: EnvelopeHeader,
): Promise<{ readonly ikPublic: Uint8Array }> {
  try {
    const certificate = await verifyCertificate(
      store,
      context.senderCertificate,
      header.senderId,
      context.receivedAt,
      0,
    )
    if (!equalBytes(certificate.serial, header.senderCertSerial)) {
      throw new Rejected('signature_invalid')
    }
    // KEY-34, CDC 7.7 étape 6 : un certificat révoqué à la réception ou avant ne vaut plus rien.
    if (context.senderRevokedAt !== null && context.senderRevokedAt <= context.receivedAt) {
      throw new Rejected('signature_invalid')
    }
    return certificate
  } catch (error) {
    if (error instanceof CertificateRejectedError) {
      throw new Rejected('signature_invalid')
    }
    throw error
  }
}

function sized(text: string, length: number): Uint8Array<ArrayBuffer> {
  const value = fromBase64Url(text)
  if (value.length !== length) {
    throw new MessageFormatError(`enveloppe : ${String(length)} octets attendus`)
  }
  return value
}
