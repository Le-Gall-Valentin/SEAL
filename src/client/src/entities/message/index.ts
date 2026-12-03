// API publique de la tranche message (ADR 0012, ADR 0047) : moteur de réception des messages (CDC 7.7).
export type {
  HistoryPage,
  IMessagesApi,
  RecordedCertificate,
  StoredEnvelope,
} from './api/IMessagesApi'
export { messagesApi } from './api/messagesApi'
export {
  catchUp,
  catchUpAll,
  markKeysStale,
  MESSAGES_ROOT_KEY,
  messagesKey,
  readUserKeys,
  receiveRealtime,
  userKeysKey,
} from './model/messageCache'
export { MessagesApiProvider, useMessagesApi } from './model/messagesPort'
export type { MembershipPeriod, MessageStatus } from './model/receptionRules'
export {
  type ConversationMessages,
  type OpenConversation,
  useConversationMessages,
} from './model/useConversationMessages'
export type { MessageView } from './model/verifyIncoming'
export {
  clockLabel,
  dayLabel,
  gapBounds,
  listTime,
  readUpTo,
  type SealState,
  sealOf,
  type ThreadItem,
  threadItems,
} from './model/thread'
export { MessageEntry } from './ui/MessageEntry'
export { type Preview, previewOf, type PreviewState } from './model/preview'
export { type PreviewSource, useConversationPreviews } from './model/useConversationPreviews'
export { claimedSenderOf } from './model/verifyIncoming'
export type { ReceiptMark } from './model/receiptMarks'
export { receiveRelayedReceipts } from './model/receiptsCache'
export { useReceiptMarks } from './model/useReceiptMarks'
export { useProofSource } from './model/useProofSource'
