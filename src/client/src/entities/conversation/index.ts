// API publique de la tranche conversation (ADR 0012) : lecture des conversations (14.5, ADR 0039, ADR 0041).
export type {
  Conversation,
  ConversationType,
  IConversationsApi,
  Member,
  MemberRole,
  MembershipPeriod,
  GroupOpBody,
} from './api/IConversationsApi'
export { CONVERSATION_RESPONSE, conversationOf, conversationsApi } from './api/conversationsApi'
export type { IReadPointerApi } from './api/IReadPointerApi'
export { readPointerApi } from './api/readPointerApi'
export { GROUP_NAME_MAX_LENGTH, GROUP_NAME_RAW_MAX_LENGTH, MAX_MEMBERS } from './config/limits'
export { ConversationsApiProvider } from './model/conversationsPort'
export { ReadPointerApiProvider } from './model/readPointerPort'
export { type ReadTarget, useReadPointer } from './model/useReadPointer'
export { useConversationReader } from './model/useConversationReader'
export { useConversationTitle } from './model/useConversationTitle'
export { useSenderName } from './model/useSenderName'
export { conversationFailureOf } from './model/conversationFailure'
export type { ConversationFailure } from './model/conversationFailure'
export {
  canAdd,
  canLeave,
  sendsReadState,
  canRemove,
  canRename,
  counterpartOf,
  firstNameOf,
  counterpartDeleted,
  hasNoCounterpart,
  isAdmin,
  formerMemberLabel,
  formerMemberUsername,
  isDeletedAccount,
  isGroupNameValid,
  matchConversation,
  memberFirstName,
  memberOf,
  otherFirstNames,
  seatsLeft,
  senderFirstName,
  sortConversations,
  hasTitle,
  titleOf,
} from './model/conversations'
export {
  cachedConversation,
  type IncomingMessage,
  invalidateConversations,
  markConversationsStale,
  recordIncomingMessage,
  recordSentSeq,
  refetchConversations,
  storeConversation,
  useConversation,
  useConversations,
} from './model/useConversations'
export { clearTyping, recordTyping, useTypists } from './model/typing'
export { ConversationAlert } from './ui/ConversationAlert'
export { ConversationAvatar } from './ui/ConversationAvatar'
export { GroupNameField } from './ui/GroupNameField'
