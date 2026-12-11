import { createPort } from '@/shared/lib'
import type { IPrivacyApi } from '../api/IPrivacyApi'

// ADR 0024, point 7 : port IPrivacyApi, fourni par la racine de composition ou par une doublure.
const port = createPort<IPrivacyApi>('PrivacyApiProvider')

export const PrivacyApiProvider = port.Provider
export const usePrivacyApi = port.usePort
