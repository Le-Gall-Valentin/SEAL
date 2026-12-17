import { z } from 'zod'
import { pageSchema, request } from '@/shared/api'
import {
  type ISecurityEventsApi,
  SECURITY_EVENT_TYPES,
  type SecurityEventsPage,
} from './ISecurityEventsApi'

/** ADR 0058 (décision 1) : la carte montre les 20 derniers événements, puis la suite à la demande. */
export const SECURITY_EVENTS_LIMIT = 20

/** SEC-01 : réponse bornée et typée ; type hors liste blanche et champs inconnus refusés. */
export const SECURITY_EVENTS_PAGE = pageSchema(
  z.strictObject({
    id: z.uuid(),
    type: z.enum(SECURITY_EVENT_TYPES),
    occurredAt: z.iso.datetime(),
    ipPrefix: z.string().max(64).nullable(),
    browser: z.string().max(40).nullable(),
    os: z.string().max(40).nullable(),
    detail: z.string().max(64).nullable(),
  }),
)

function toPage(dto: z.infer<typeof SECURITY_EVENTS_PAGE>): SecurityEventsPage {
  return {
    items: dto.items.map((item) => ({ ...item, occurredAt: new Date(item.occurredAt) })),
    next: dto.next,
  }
}

/** Adaptateur HTTP du port ISecurityEventsApi. */
export const securityEventsApi: ISecurityEventsApi = {
  page(before, signal) {
    const cursor = before === null ? '' : `&before=${encodeURIComponent(before)}`
    return request(
      `/api/v1/account/security-events?limit=${String(SECURITY_EVENTS_LIMIT)}${cursor}`,
      SECURITY_EVENTS_PAGE.transform(toPage),
      signal ? { signal } : {},
    )
  },
}
