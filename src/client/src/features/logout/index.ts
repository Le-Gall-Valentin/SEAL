// API publique de la fonctionnalité logout (ADR 0012) : « Se déconnecter », et « Se déconnecter et effacer les clés de
// cet appareil » (KEY-42, ADR 0054 décision 1).
export type { ILogoutApi } from './api/ILogoutApi'
export { logoutApi } from './api/logoutApi'
export { LogoutApiProvider } from './model/logoutApiPort'
export { EraseKeysButton } from './ui/EraseKeysButton'
export { LogoutButton } from './ui/LogoutButton'
