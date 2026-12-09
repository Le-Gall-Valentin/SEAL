import { requestNoContent } from '@/shared/api'
import type { ILinkIdentityApi } from './ILinkIdentityApi'

/** Adaptateur HTTP du port ILinkIdentityApi ; les fournisseurs viennent d'un ensemble fermé. */
export const linkIdentityApi: ILinkIdentityApi = {
  startLink(provider) {
    return requestNoContent(`/api/v1/account/identities/${provider}/link`, { method: 'POST' })
  },
  navigate(path) {
    window.location.assign(path)
  },
  unlink(provider) {
    return requestNoContent(`/api/v1/account/identities/${provider}`, { method: 'DELETE' })
  },
}
