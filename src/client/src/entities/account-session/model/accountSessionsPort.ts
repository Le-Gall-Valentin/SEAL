import { createPort } from '@/shared/lib'
import type { IAccountSessionsApi } from '../api/IAccountSessionsApi'

// ADR 0024, point 7 : port IAccountSessionsApi, fourni par la racine de composition ou par une doublure.
const port = createPort<IAccountSessionsApi>('AccountSessionsApiProvider')

export const AccountSessionsApiProvider = port.Provider
export const useAccountSessionsApi = port.usePort
