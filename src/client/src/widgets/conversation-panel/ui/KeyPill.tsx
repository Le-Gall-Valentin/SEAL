import type { Ref } from 'react'
import { useContactKeys } from '@/entities/contact'
import { type Conversation, memberFirstName } from '@/entities/conversation'
import { Empreinte, useFingerprint } from '@/entities/key'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { conversationPanelMessages } from '../i18n'
import { WarningIcon } from './icons'

interface KeyPillProps {
  readonly me: string
  readonly conversation: Conversation
  readonly small: boolean
  /** Le panneau « Sécurité de la conversation » est ouvert. */
  readonly open: boolean
  readonly onCompare: (userId: string) => void
  /** Reprend le focus quand l'aside se ferme (WCAG 2.4.3). */
  readonly buttonRef?: Ref<HTMLButtonElement> | undefined
}

const LABEL = {
  verified: 'keyVerifiedLabel',
  unverified: 'keyUnverifiedLabel',
  changed: 'keyChangedLabel',
} as const

const TEXT = {
  verified: 'keyVerified',
  unverified: 'keyUnverified',
  changed: 'keyChanged',
} as const

/**
 * KEY-52, ADR 0054 (décision 6), maquettes Conv-Telephone-Fil, Securite-Ordinateur et Conv-Ordinateur : la pastille de
 * clé de l'en-tête, qui ouvre la comparaison des empreintes. En directe : le motif de 16 px et « Clé vérifiée » ou
 * « Clé non vérifiée », ou « Clé modifiée » en ambre. En groupe, seulement « Clé modifiée », pour le premier membre
 * dont une nouvelle clé attend. Échec fermé : sans clé connue, pas de pastille.
 */
export function KeyPill({ me, conversation, small, open, onCompare, buttonRef }: KeyPillProps) {
  const t = useMessages(conversationPanelMessages)
  const others = conversation.members
    .map((member) => member.userId)
    .filter((userId) => userId !== me)
  const keys = useContactKeys(me, others)
  const direct = conversation.type === 'DIRECT'
  const userId = direct ? others[0] : others.find((other) => keys.get(other)?.status === 'changed')
  const key = userId === undefined ? undefined : keys.get(userId)
  const fingerprint = useFingerprint(key?.status === 'changed' ? undefined : key?.ikPublic)
  if (userId === undefined || key === undefined) {
    return null
  }
  const changed = key.status === 'changed'
  const name = isolate(memberFirstName(conversation, userId) ?? '')
  return (
    <button
      type="button"
      ref={buttonRef}
      aria-label={t(LABEL[key.status], { name })}
      aria-expanded={open}
      onClick={() => {
        onCompare(userId)
      }}
      className={`inline-flex flex-none items-center gap-1.5 rounded-full pl-2 text-[12px] font-semibold ${
        small ? 'h-11 pr-2.5' : 'h-9 pr-3'
      } ${
        changed
          ? 'bg-warning-soft text-warning inset-ring inset-ring-warning-line'
          : 'bg-sunken text-ink-2 inset-ring inset-ring-line'
      }`}
    >
      {changed ? (
        <WarningIcon />
      ) : (
        fingerprint !== undefined && <Empreinte fingerprint={fingerprint} size={16} />
      )}
      {t(TEXT[key.status])}
    </button>
  )
}
