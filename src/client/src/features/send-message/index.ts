// API publique de la tranche send-message (ADR 0012, ADR 0047) : envoi d'un message (CDC 7.5).
export type { SendResult, SendTarget } from './model/sendMessage'
export { createSendMessageApi, type ISendMessageApi } from './api/sendMessageApi'
export { SendMessageApiProvider } from './model/sendMessagePort'
export { useSendMessage } from './model/useSendMessage'
export { Composer } from './ui/Composer'
