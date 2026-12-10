// API publique de la fonctionnalité link-identity (ACC-04, ADR 0012).
export type { ILinkIdentityApi } from './api/ILinkIdentityApi'
export { linkIdentityApi } from './api/linkIdentityApi'
export { LinkIdentityApiProvider } from './model/linkIdentityApiPort'
export { useLinkIdentity } from './model/useLinkIdentity'
export { LinkButton } from './ui/LinkButtons'
export { LinkFailureAlert } from './ui/LinkFailureAlert'
