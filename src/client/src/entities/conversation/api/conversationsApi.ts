import { z } from 'zod'
import {
  isDisplayNameReadable,
  isNameReadable,
  isUsernameWellFormed,
} from '@/entities/account/@x/conversation'
import { pagePath, pageSchema, request } from '@/shared/api'
import { GROUP_NAME_MAX_LENGTH, GROUP_NAME_RAW_MAX_LENGTH, MAX_MEMBERS } from '../config/limits'
import type { Conversation, IConversationsApi } from './IConversationsApi'

const UUID = z.uuid()
// SEC-01, AUTH-01, ACC-03 : le nom d'un autre compte qui ne suit pas les règles d'écriture est refusé (échec fermé),
// à la règle de lecture de l'ADR 0042.
// ACC-07, ADR 0055 (décision 9) : un compte supprimé n'a ni identifiant ni nom affiché.
const ROLE = z.enum(['ADMIN', 'MEMBER'])
const MEMBER = z.union([
  z.strictObject({
    userId: UUID,
    username: z.string().max(20).refine(isUsernameWellFormed),
    displayName: z.string().max(200).refine(isDisplayNameReadable),
    role: ROLE,
    deleted: z.literal(false),
  }),
  z
    .strictObject({
      userId: UUID,
      username: z.null(),
      displayName: z.null(),
      role: ROLE,
      deleted: z.literal(true),
    })
    .transform((member) => ({ ...member, username: '', displayName: '' })),
])

const MEMBERSHIP = z
  .strictObject({
    userId: UUID,
    joinedSeq: z.int().min(0),
    leftSeq: z.int().min(0).nullable(),
    // ADR 0055 (décision 14) : compte supprimé, dont les messages sont signés « Compte supprimé ».
    deleted: z.boolean(),
  })
  .refine((period) => period.leftSeq === null || period.leftSeq >= period.joinedSeq)

const COMMON = {
  id: UUID,
  members: z.array(MEMBER).min(1).max(MAX_MEMBERS),
  createdAt: z.iso.datetime(),
  lastServerSeq: z.int().min(0),
  unreadCount: z.int().min(0),
  lastSenderSeq: z.int().min(0).nullable(),
  // CNV-04, ADR 0046 : le dernier message visible, élément de l'historique ; l'enveloppe est lue par le moteur (PR 3).
  lastEnvelope: z
    .strictObject({
      serverSeq: z.int().min(1),
      serverReceivedAt: z.iso.datetime(),
      envelope: z.record(z.string(), z.unknown()),
      // NR-03, ADR 0049 : opaque ici, lu par la vérification de l'aperçu.
      timestampToken: z.record(z.string(), z.unknown()).optional(),
    })
    .nullable(),
  // ADR 0046 (décisions 6 et 7), 7.7 étape 8 : les périodes d'appartenance que le lecteur voit.
  memberships: z.array(MEMBERSHIP),
  // CNV-07, ADR 0056 (décision 22) : groupe quitté, servi tel qu'au départ du lecteur.
  left: z.boolean(),
}

/** SEC-01 : vue d'une conversation (14.5, ADR 0039 point 6), champs inconnus refusés. */
export const CONVERSATION_RESPONSE = z.discriminatedUnion('type', [
  z.strictObject({
    ...COMMON,
    type: z.literal('DIRECT'),
    name: z.null(),
    members: z.array(MEMBER).min(1).max(2),
  }),
  z.strictObject({
    ...COMMON,
    type: z.literal('GROUP'),
    name: z
      .string()
      .max(GROUP_NAME_RAW_MAX_LENGTH)
      .refine((name) => isNameReadable(name, GROUP_NAME_MAX_LENGTH)),
  }),
])

/** La page de `GET /conversations`, telle que la lit l'adaptateur. */
export const CONVERSATIONS_PAGE = pageSchema(CONVERSATION_RESPONSE)

/** Vue reçue, date convertie ; aussi la réponse des créations, ajouts et renommages (features). */
export function conversationOf(dto: z.infer<typeof CONVERSATION_RESPONSE>): Conversation {
  return {
    id: dto.id,
    type: dto.type,
    name: dto.name,
    members: dto.members,
    createdAt: new Date(dto.createdAt),
    lastServerSeq: dto.lastServerSeq,
    lastSenderSeq: dto.lastSenderSeq,
    memberships: dto.memberships,
    lastEnvelope:
      dto.lastEnvelope === null
        ? null
        : { ...dto.lastEnvelope, serverReceivedAt: Date.parse(dto.lastEnvelope.serverReceivedAt) },
    unreadCount: dto.unreadCount,
    left: dto.left,
  }
}

function options(signal: AbortSignal | undefined) {
  return signal ? { signal } : {}
}

/** Adaptateur HTTP du port IConversationsApi. */
export const conversationsApi: IConversationsApi = {
  async list(after, signal) {
    const page = await request(
      pagePath('/api/v1/conversations', after),
      CONVERSATIONS_PAGE,
      options(signal),
    )
    return { next: page.next, items: page.items.map(conversationOf) }
  },

  async get(id, signal) {
    return conversationOf(
      await request(
        `/api/v1/conversations/${encodeURIComponent(id)}`,
        // A08, CDC 3 : la vue rendue doit être celle de la conversation demandée (échec fermé).
        CONVERSATION_RESPONSE.refine((conversation) => conversation.id === id),
        options(signal),
      ),
    )
  },
}
