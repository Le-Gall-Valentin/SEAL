import { createPort } from '@/shared/lib'
import type { ISendMessageApi } from '../api/sendMessageApi'

// ADR 0012, ADR 0024 point 7 : port ISendMessageApi, fourni par la racine de composition ou par une doublure.
const port = createPort<ISendMessageApi>('SendMessageApiProvider')

export const SendMessageApiProvider = port.Provider
export const useSendMessageApi = port.usePort
