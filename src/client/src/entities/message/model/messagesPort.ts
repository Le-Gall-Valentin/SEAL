import { createPort } from '@/shared/lib'
import type { IMessagesApi } from '../api/IMessagesApi'

// ADR 0024, point 7 : port IMessagesApi, fourni par la racine de composition ou par une doublure.
const port = createPort<IMessagesApi>('MessagesApiProvider')

export const MessagesApiProvider = port.Provider
export const useMessagesApi = port.usePort
