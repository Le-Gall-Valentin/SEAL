// API publique de la fonctionnalité block-user (FRD-12, ADR 0012, ADR 0056).
export type { BlockedUser, IBlocksApi } from './api/IBlocksApi'
export { blocksApi } from './api/blocksApi'
export { BlocksApiProvider } from './model/blocksPort'
export { BlockedUsersCard } from './ui/BlockedUsersCard'
export { BlockUserDialog } from './ui/BlockUserDialog'
