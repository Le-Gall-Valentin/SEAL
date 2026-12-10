import { createPort } from '@/shared/lib'
import type { ITotpLoginApi } from '../api/ITotpLoginApi'

// ADR 0024, point 7 : port ITotpLoginApi, fourni par la racine de composition ou par une doublure dans les tests.
const port = createPort<ITotpLoginApi>('TotpLoginApiProvider')

export const TotpLoginApiProvider = port.Provider
export const useTotpLoginApi = port.usePort
