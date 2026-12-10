import { reloadCsrf, requestNoContent } from '@/shared/api'
import type { ITotpLoginApi } from './ITotpLoginApi'

/** Adaptateur HTTP du port ITotpLoginApi. */
export const totpLoginApi: ITotpLoginApi = {
  async verify(code) {
    await requestNoContent('/api/v1/auth/login/totp', { method: 'POST', body: { code } })
    // AUTH-23, AUTH-60 : la session change d'identifiant et perd son jeton CSRF ; la première requête non sûre
    // rechargerait de toute façon un jeton absent (shared/api).
    await reloadCsrf().catch(() => undefined)
  },
}
