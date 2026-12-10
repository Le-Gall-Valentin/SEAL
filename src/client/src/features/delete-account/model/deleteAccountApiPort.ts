import { createPort } from '@/shared/lib'
import type { IDeleteAccountApi } from '../api/IDeleteAccountApi'

// ADR 0024, point 7 : port IDeleteAccountApi, fourni par la racine de composition ou par une doublure dans les tests.
const port = createPort<IDeleteAccountApi>('DeleteAccountApiProvider')

export const DeleteAccountApiProvider = port.Provider
export const useDeleteAccountApi = port.usePort
