// API publique de la tranche authority (ADR 0012) : Autorité SEAL épinglée (KEY-11).
export type { AuthorityView, IAuthorityApi, InclusionView, TreeHeadView } from './api/IAuthorityApi'
export { authorityApi } from './api/authorityApi'
export { AuthorityApiProvider } from './model/authorityApiPort'
export { useAuthorityCheck } from './model/useAuthorityCheck'
export { useTransparencyCheck } from './model/useTransparencyCheck'
export { usePinnedAuthorityFingerprint } from './model/usePinnedAuthorityFingerprint'
