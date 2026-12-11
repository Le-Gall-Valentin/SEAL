import { createPort } from '@/shared/lib'
import type { BlockedUser, IBlocksApi } from '../api/IBlocksApi'

// ADR 0024, point 7 : port IBlocksApi, fourni par la racine de composition ou par une doublure.
const port = createPort<IBlocksApi>('BlocksApiProvider')

export const BlocksApiProvider = port.Provider
export const useBlocksApi = port.usePort

// Les écrans et leurs tests lisent les types du port par le modèle (ADR 0012 : ui → model → api).
export type { BlockedUser, IBlocksApi }
