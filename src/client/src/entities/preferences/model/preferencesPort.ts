import { createPort } from '@/shared/lib'
import type { IPreferencesApi } from '../api/IPreferencesApi'

// ADR 0024, point 7 : port IPreferencesApi, fourni par la racine de composition ou par une doublure.
const port = createPort<IPreferencesApi>('PreferencesApiProvider')

export const PreferencesApiProvider = port.Provider
export const usePreferencesApi = port.usePort
