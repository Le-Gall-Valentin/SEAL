import { createPort } from '@/shared/lib'
import type { ISendReceiptsApi } from '../api/sendReceiptsApi'

// ADR 0012, ADR 0024 point 7 : port ISendReceiptsApi, fourni par la racine de composition ou par une doublure.
const port = createPort<ISendReceiptsApi>('SendReceiptsApiProvider')

export const SendReceiptsApiProvider = port.Provider
export const useSendReceiptsApi = port.usePort
