import { z } from 'zod'
import { reloadCsrf, request, requestNoContent } from '@/shared/api'
import type { ITotpSetupApi } from './ITotpSetupApi'

/** SEC-01 : secret de 160 bits en base32 (32 caractères), URI otpauth:// bornée. */
export const ENROLLMENT = z.object({
  secret: z.string().regex(/^[A-Z2-7]{32}$/),
  uri: z.string().max(512).startsWith('otpauth://totp/SEAL:'),
})

/** AUTH-43 : exactement 10 codes XXXX-XXXX-XXXX-XXXX. */
export const RECOVERY_CODES = z
  .object({
    recoveryCodes: z.array(z.string().regex(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/)).length(10),
  })
  .transform((dto) => dto.recoveryCodes)

/** Adaptateur HTTP du port ITotpSetupApi. */
export const totpSetupApi: ITotpSetupApi = {
  setup() {
    return request('/api/v1/account/totp/setup', ENROLLMENT, { method: 'POST' })
  },
  async enable(code) {
    const codes = await request('/api/v1/account/totp/enable', RECOVERY_CODES, {
      method: 'POST',
      body: { code },
    })
    // AUTH-23, ADR 0055 : la session gagne le facteur TOTP sous un nouvel identifiant, sans jeton CSRF.
    await reloadCsrf().catch(() => undefined)
    return codes
  },
  disable(code) {
    return requestNoContent('/api/v1/account/totp/disable', { method: 'POST', body: { code } })
  },
  regenerateRecoveryCodes() {
    return request('/api/v1/account/totp/recovery-codes', RECOVERY_CODES, { method: 'POST' })
  },
}
