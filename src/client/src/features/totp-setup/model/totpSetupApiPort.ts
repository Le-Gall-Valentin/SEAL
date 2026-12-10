import { createPort } from '@/shared/lib'
import type { ITotpSetupApi } from '../api/ITotpSetupApi'

// ADR 0024, point 7 : port ITotpSetupApi, fourni par la racine de composition ou par une doublure dans les tests.
const port = createPort<ITotpSetupApi>('TotpSetupApiProvider')

export const TotpSetupApiProvider = port.Provider
export const useTotpSetupApi = port.usePort
