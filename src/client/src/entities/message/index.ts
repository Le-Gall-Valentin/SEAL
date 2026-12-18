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
export { BubbleMeta, BubbleShell } from './ui/BubbleShell'
export { THREAD_COLUMN_WIDTH, THREAD_GROUP_MARGIN } from './ui/threadLayout'
export { type Preview, previewOf, type PreviewState } from './model/preview'
export { type PreviewSource, useConversationPreviews } from './model/useConversationPreviews'
export { claimedSenderOf } from './model/verifyIncoming'
export type { ReceiptMark } from './model/receiptMarks'
export { receiveRelayedReceipts } from './model/receiptsCache'
export { useReceiptMarks } from './model/useReceiptMarks'
export { useProofSource } from './model/useProofSource'
// GRP-12, GRP-13 : journal de groupe signé, vérifié et confronté à la vue du serveur (ADR 0051).
export { departureOf, type GroupState } from './model/groupChain'
export { markGroupOpsStale, receiveGroupOp } from './model/groupOpsCache'
export {
  type GroupVerdict,
  type GroupView,
  receptionHistory,
  useGroupJournal,
} from './model/useGroupJournal'
export { GroupActionUnavailable, type IGroupOpSigner } from './model/groupOpSigner'
export {
  GroupOpSignerProvider,
  GroupOpSigning,
  useGroupOpSignerPort,
} from './model/groupOpSignerPort'
export type { GroupStanding } from './model/groupOpsCache'
export { useGroupCompromised, useGroupStanding } from './model/useGroupCompromised'
export { useOpenPreview } from './model/useOpenPreview'
