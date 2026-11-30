import { createPort } from '@/shared/lib'
import type { IReadPointerApi } from '../api/IReadPointerApi'

// ADR 0024, point 7 : port IReadPointerApi, fourni par la racine de composition ou par une doublure.
const port = createPort<IReadPointerApi>('ReadPointerApiProvider')

export const ReadPointerApiProvider = port.Provider
export const useReadPointerApi = port.usePort
