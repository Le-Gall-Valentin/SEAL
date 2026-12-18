// API publique du segment shared/crypto (ADR 0012, point 8) : des structures typées seulement, comme
// encodeSignedPayload, jamais une primitive générique ni un sign(bytes). L'encodeur canonique et la vérification
// Ed25519 restent internes au segment, leurs tests compris.
export { checkCryptoSupport } from './support'
export {
  generateRecoveryKey,
  parseRecoveryKey,
  pickRecoveryGroups,
  type RecoveryKey,
  RecoveryKeyFormatError,
} from './recovery'
export {
  addSubkey,
  generateKeyring,
  keepsKeyring,
  type Keyring,
  type NewKeyring,
  openVault,
  redateSubkey,
  reopenVault,
  rewrapVault,
  type SubkeyInfo,
} from './keyring'
export {
  type VaultPayload,
  VaultOpenError,
  type VaultRejection,
  vaultFromWire,
  vaultToWire,
  type VaultWire,
} from './vault'
export {
  bindSubkey,
  type IdentityProof,
  proveIdentity,
  type SubkeyBindingWire,
} from './publication'
export {
  type ContactEntry,
  type GroupHead,
  type KeyStore,
  type ObservedKey,
  KeyStoreBlockedError,
  eraseKeyStore,
  openKeyStore,
  ownCertificateSerial,
  type StoredCertificate,
} from './keystore'
export {
  type AuthorityCheck,
  authorityFingerprint,
  checkAuthority,
  type ServedAuthority,
} from './authority'
export { FingerprintError, identityFingerprint } from './fingerprint'
export {
  CertificateRejectedError,
  type CertificateRejection,
  type ExpectedOwner,
  type ServedCertificate,
  storeOwnCertificate,
  verifyAccountCertificate,
  verifyOwnCertificate,
} from './certificate'
// KEY-05, MSG-50 : noms des KEM d'une sous-clé, tels que les porte la liaison (PROTOCOL.md 4.4).
export { KEM, XWING_KEM } from './identity'
// sealMessage lève HpkeSealError pour une sous-clé de destinataire inutilisable (RFC 9180, 7.1.4).
export { HpkeSealError } from './hpke'
// sealMessage lève aussi MessageFormatError (brouillon hors du format) et Base64UrlError (numéro de série illisible).
export { Base64UrlError } from './base64url'
export {
  type EnvelopeWire,
  MAX_BODY_CODE_POINTS,
  MessageFormatError,
  type WrapWire,
} from './messageFormat'
export { type MessageDraft, MessageTooLongError, sealMessage } from './sealMessage'
export {
  type IncomingContext,
  type MessageRejection,
  type MessageWarning,
  type OpenedMessage,
  openMessage,
  type ReceivedMessage,
} from './openMessage'
export {
  compareOwnKeys,
  isServed,
  type KeysComparison,
  neverPublished,
  type ServedKeys,
} from './ownKeys'
export {
  type ChosenSubkey,
  chooseSubkey,
  type ServedSubkey,
  type ServedUserKeys,
  SubkeyUnavailableError,
  type SubkeyUnavailableReason,
} from './recipientKeys'
// Non-répudiation (CDC 9, ADR 0049) : jeton d'horodatage, liste de révocation et accusés signés.
export { type TimestampExpectation, verifyTimestampToken } from './timestamp'
export { type ServedCrl, type VerifiedCrl, verifyCrl } from './crl'
export {
  certificateLogged,
  checkTransparency,
  type ServedInclusion,
  type ServedTreeHead,
  type TransparencyCheck,
  type TransparencySource,
} from './transparency'
export {
  type ReceiptKind,
  type ReceiptRequest,
  type RecipientCertificate,
  type ServedReceipt,
  signReceipt,
  verifyReceipt,
  verifyReceiptFrom,
} from './receipt'
// GRP-10, GRP-12 : opération de groupe signée (PROTOCOL.md 12, ADR 0051).
export {
  GROUP_MAX_MEMBERS,
  GROUP_OP,
  ZERO_OP_HASH,
  encodeGroupOp,
  GroupOpFormatError,
  type GroupOpFields,
  groupOpHash,
  type GroupOpRequest,
  newGroupId,
  type GroupOpType,
  type ServedGroupOp,
  servedGroupOpHash,
  signGroupOp,
  verifyGroupOpFrom,
} from './groupOp'
// NR-06 : fichier de preuve d'un message (PROTOCOL.md 11, ADR 0049).
export { buildProof, type ProofReceipt, type ProofSource } from './proof'
