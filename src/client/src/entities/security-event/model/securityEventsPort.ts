import { createPort } from '@/shared/lib'
import type { ISecurityEventsApi } from '../api/ISecurityEventsApi'

// ADR 0024, point 7 : port ISecurityEventsApi, fourni par la racine de composition ou par une doublure.
const port = createPort<ISecurityEventsApi>('SecurityEventsApiProvider')

export const SecurityEventsApiProvider = port.Provider
export const useSecurityEventsApi = port.usePort
