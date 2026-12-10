// API publique de la fonctionnalité delete-account (ACC-07, ADR 0012).
export type { IDeleteAccountApi } from './api/IDeleteAccountApi'
export { deleteAccountApi } from './api/deleteAccountApi'
export { DeleteAccountApiProvider } from './model/deleteAccountApiPort'
export { DeleteAccountCard } from './ui/DeleteAccountCard'
