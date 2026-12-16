import { z } from 'zod'
import { request } from '@/shared/api'
import type { IPrivacyApi, Privacy } from './IPrivacyApi'

const PATH = '/api/v1/account/privacy'

/** SEC-01 : réponse fermée (ADR 0056, décision 3). */
export const PRIVACY: z.ZodType<Privacy> = z.strictObject({
  invitationPolicy: z.enum(['EVERYONE', 'NOBODY']),
  readReceipts: z.boolean(),
  typingIndicators: z.boolean(),
})

/** Adaptateur HTTP du port IPrivacyApi. */
export const privacyApi: IPrivacyApi = {
  privacy(signal) {
    return request(PATH, PRIVACY, signal ? { signal } : {})
  },
  save(privacy) {
    return request(PATH, PRIVACY, { method: 'PUT', body: privacy })
  },
}
