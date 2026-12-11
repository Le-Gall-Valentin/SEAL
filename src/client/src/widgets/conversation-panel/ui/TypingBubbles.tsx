import { initialsOf } from '@/entities/account'
import { type Conversation, memberFirstName, memberOf } from '@/entities/conversation'
import { tintOf } from '@/entities/friend'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { Avatar } from '@/shared/ui'
import { conversationPanelMessages } from '../i18n'

/** Maquettes Conv-Ordinateur, Conv-Tablette, Conv-Telephone-Fil : marge des groupes (14, 12, 10 px). */
const MARGIN = { large: 'mt-3.5', medium: 'mt-3', small: 'mt-2.5' } as const

/**
 * CNV-09, ADR 0056 (décision 7), maquettes Conv-Ordinateur et Signes : une bulle « X écrit » par membre qui écrit, au
 * bas du fil (trois au plus) ; dans un groupe, son avatar comme en tête de ses messages. Un auteur absent de la vue
 * n'est pas montré.
 */
export function TypingBubbles({
  conversation,
  typists,
  variant,
}: {
  readonly conversation: Conversation
  readonly typists: readonly string[]
  readonly variant: 'large' | 'medium' | 'small'
}) {
  const t = useMessages(conversationPanelMessages)
  const group = conversation.type === 'GROUP'
  return typists.map((userId) => {
    const member = memberOf(conversation, userId)
    const name = memberFirstName(conversation, userId)
    if (member === undefined || name === undefined) {
      return null
    }
    return (
      <li key={userId} className={`${MARGIN[variant]} flex items-end gap-2`}>
        {group && (
          <Avatar
            initials={initialsOf(member.displayName)}
            tint={tintOf(member.userId)}
            size={28}
          />
        )}
        <span
          role="img"
          aria-label={t('typing', { name: isolate(name) })}
          className="inline-flex gap-1 rounded-[4px_16px_16px_16px] bg-bubble-in px-3.5 py-3 bubble-edge"
        >
          <span className="size-1.5 rounded-full bg-ink-3" />
          <span className="size-1.5 rounded-full bg-ink-3 opacity-70" />
          <span className="size-1.5 rounded-full bg-ink-3 opacity-45" />
        </span>
      </li>
    )
  })
}
