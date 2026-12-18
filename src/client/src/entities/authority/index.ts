// API publique de la tranche authority (ADR 0012) : Autorité SEAL épinglée (KEY-11).
export type { AuthorityView, IAuthorityApi, InclusionView, TreeHeadView } from './api/IAuthorityApi'
export { authorityApi } from './api/authorityApi'
export { AuthorityApiProvider } from './model/authorityApiPort'
export { useAuthorityCheck } from './model/useAuthorityCheck'
export { useTransparencyCheck } from './model/useTransparencyCheck'
export { usePinnedAuthorityFingerprint } from './model/usePinnedAuthorityFingerprint'
// KEY-34, ADR 0061 (décision 11) : la page « Identité SEAL modifiée » cherche l'ancien certificat dans la liste vérifiée.
export { useRevocationReader } from './model/revocationList'
// KEY-34, ADR 0061 (décision 16) : le certificat servi pour le compte est-il inscrit au journal ?
export { useCertificateLogged } from './model/useCertificateLogged'
