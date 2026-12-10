import { createPort } from '@/shared/lib'
import type { ILinkIdentityApi } from '../api/ILinkIdentityApi'

// ADR 0024, point 7 : port ILinkIdentityApi, fourni par la racine de composition ou par une doublure dans les tests.
const port = createPort<ILinkIdentityApi>('LinkIdentityApiProvider')

export const LinkIdentityApiProvider = port.Provider
export const useLinkIdentityApi = port.usePort
