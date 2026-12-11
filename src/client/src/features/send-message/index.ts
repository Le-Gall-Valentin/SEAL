// API publique de la tranche send-message (ADR 0012, ADR 0047) : envoi d'un message (CDC 7.5).
export type { SendResult, SendTarget } from './model/sendMessage'
export { createSendMessageApi, type ISendMessageApi } from './api/sendMessageApi'
export { SendMessageApiProvider } from './model/sendMessagePort'
export { targetOf } from './model/sendTarget'
export { useSendMessage } from './model/useSendMessage'
export { useTypingSignal } from './model/useTypingSignal'
export { OfflineQueueProvider, useOfflineQueue } from './model/offlineQueueStore'
export {
  type ComposeOutcome,
  useComposeSend,
  useConversationSend,
} from './model/useConversationSend'
export { QueuedMessages, useQueuedIn } from './ui/QueuedMessages'
export { QueuedSenders } from './ui/QueuedSenders'
export { Composer } from './ui/Composer'
