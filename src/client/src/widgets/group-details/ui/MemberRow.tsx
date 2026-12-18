import { initialsOf } from '@/entities/account'
import type { ContactKey } from '@/entities/contact'
import type { Member } from '@/entities/conversation'
import { tintOf } from '@/entities/friend'
import { Empreinte, useFingerprint } from '@/entities/key'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { Avatar } from '@/shared/ui'
import { groupDetailsMessages } from '../i18n'
import { PersonMinusIcon } from './icons'
import { Tag } from './parts'

const KEY_STATE = {
  verified: { text: 'keyVerified', color: 'text-accent-text' },
  unverified: { text: 'keyUnverified', color: 'text-ink-3' },
  changed: { text: 'keyChanged', color: 'text-warning' },
} as const

/** KEY-52, ADR 0054 (décision 7) : la clé d'un membre vue par l'appareil, ou rien tant qu'elle n'est pas connue. */
export type MemberIdentity =
  (Pick<ContactKey, 'ikPublic'> & { readonly status?: ContactKey['status'] }) | undefined

/**
 * GRP-04 : un membre d'un groupe (Conv-Ordinateur, Conv-Tablette) : « Vous », « Admin », « Pas dans vos amis », et
 * « Retirer » pour l'administrateur. KEY-52, ADR 0054 (décision 7) : le motif de 30 px de sa clé et son état, en
 * lecture seule ; la vérification se fait dans le panneau de sécurité, ouvert depuis la directe ou depuis la pastille
 * « Clé modifiée » du groupe (décision 14). Sans clé vue, ni motif ni état.
 */
export function MemberRow({
  member,
  isMe,
  friend,
  onRemove,
  identity,
}: {
  readonly member: Member
  readonly isMe: boolean
  /** Le membre est un ami de l'appelant, d'après sa liste d'amis lue. */
  readonly friend: boolean
  /** Absent : l'appelant ne peut pas le retirer (GRP-03). */
  readonly onRemove: (() => void) | undefined
  /** La clé du membre vue par l'appareil ; la vôtre, sans état. */
  readonly identity: MemberIdentity
}) {
  const t = useMessages(groupDetailsMessages)
  const fingerprint = useFingerprint(identity?.ikPublic)
  const state = identity?.status === undefined ? undefined : KEY_STATE[identity.status]
  return (
    <li className="flex items-center gap-3 border-b border-line py-2.25">
      <Avatar initials={initialsOf(member.displayName)} tint={tintOf(member.userId)} size={36} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">
            {isMe ? t('you') : member.displayName}
          </span>
          {member.role === 'ADMIN' && <Tag accent>{t('admin')}</Tag>}
          {!isMe && !friend && <Tag>{t('notFriend')}</Tag>}
        </span>
        <span className="truncate font-mono text-[12px] text-ink-3">@{member.username}</span>
        {state !== undefined && (
          <span className={`text-[12px] ${state.color}`}>{t(state.text)}</span>
        )}
      </div>
      {fingerprint !== undefined && <Empreinte fingerprint={fingerprint} size={30} />}
      {onRemove && (
        <button
          type="button"
          aria-label={t('remove', { name: isolate(member.displayName) })}
          onClick={onRemove}
          className="grid size-9 flex-none place-items-center rounded-[8px] text-ink-2 hover:bg-sunken"
        >
          <PersonMinusIcon />
        </button>
      )}
    </li>
  )
}
