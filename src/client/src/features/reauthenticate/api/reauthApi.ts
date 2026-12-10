import { reloadCsrf, requestNoContent } from '@/shared/api'
import type { IReauthApi } from './IReauthApi'

async function confirm(body: { readonly password: string } | { readonly code: string }) {
  await requestNoContent('/api/v1/auth/reauth', { method: 'POST', body })
  // AUTH-60, ADR 0034 : la session change d'identifiant et de jeton CSRF ; l'action relancée ensuite est une
  // requête non sûre. Un échec ne défait pas la ré-authentification : shared/api rechargera le jeton absent.
  await reloadCsrf().catch(() => undefined)
}

/** Adaptateur HTTP du port IReauthApi. */
export const reauthApi: IReauthApi = {
  reauthenticate: (password) => confirm({ password }),
  reauthenticateWithCode: (code) => confirm({ code }),
}
