import { type Ref, useMemo } from 'react'
import {
  type Conversation,
  ConversationAvatar,
  counterpartOf,
  otherFirstNames,
  useConversationTitle,
} from '@/entities/conversation'
import { useDateStyle, useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { Phoque, PlusIcon } from '@/shared/ui'
import { conversationPanelMessages } from '../i18n'
import { OpenConversation } from './OpenConversation'
import { BackIcon, InfoIcon } from './icons'
import { KeyPill } from './KeyPill'

interface ConversationPanelProps {
  readonly me: string
  /** La conversation ouverte ; `null` : aucune n'est choisie (ordinateur et tablette). */
  readonly conversation: Conversation | null
  readonly variant: 'large' | 'medium' | 'small'
  readonly infoOpen: boolean
  readonly onToggleInfo: () => void
  /** Bouton « Infos du groupe », qui reprend le focus quand l'aside se ferme (WCAG 2.4.3). */
  readonly infoRef?: Ref<HTMLButtonElement> | undefined
  /** KEY-52 : le panneau « Sécurité de la conversation » est ouvert (ADR 0054, décision 6). */
  readonly securityOpen: boolean
  /** KEY-52 : ouvre la comparaison des empreintes d'un membre. */
  readonly onCompare: (userId: string) => void
  /** Pastille de clé, qui reprend le focus quand l'aside de sécurité se ferme (WCAG 2.4.3). */
  readonly securityRef?: Ref<HTMLButtonElement> | undefined
  /** Téléphone : retour à la liste (Conv-Telephone-Fil). */
  readonly onBack: () => void
  readonly onNew: () => void
}

/**
 * CNV-04, CNV-05 : en-tête d'une conversation (Conv-Ordinateur, Conv-Telephone-Fil), avec sa pastille de clé (KEY-52),
 * son fil chiffré et le composeur (ADR 0048). Sans conversation choisie, l'état « Vos conversations sont scellées » d'Etats.
 */
export function ConversationPanel({
  me,
  conversation,
  variant,
  infoOpen,
  onToggleInfo,
  infoRef,
  securityOpen,
  onCompare,
  securityRef,
  onBack,
  onNew,
}: ConversationPanelProps) {
  const conversationTitle = useConversationTitle()
  const t = useMessages(conversationPanelMessages)
  // ADR 0056 (décision 2) : « …, Inès et vous », « …, Inès, and you » selon la langue.
  const { language } = useDateStyle()
  const names = useMemo(
    () => new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }),
    [language],
  )
  if (conversation === null) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <Phoque variant="neutral" size={96} />
        <h2 className="m-0 mt-3 fs-[18px] font-bold tracking-[-0.01em]">{t('sealedTitle')}</h2>
        <p className="m-0 mt-1.5 max-w-72 fs-[14px] leading-[1.45] text-pretty text-ink-2">
          {t('sealedText')}
        </p>
        <button
          type="button"
          onClick={onNew}
          className="mt-4 inline-flex h-11 items-center gap-2 rounded-[10px] bg-surface pr-4 pl-3 fs-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong"
        >
          <PlusIcon />
          {t('newConversation')}
        </button>
      </section>
    )
  }
  const title = conversationTitle(conversation, me) ?? ''
  const group = conversation.type === 'GROUP'
  const counterpart = group ? undefined : counterpartOf(conversation, me)
  // ADR 0017 : chaque prénom vient d'un autre compte et garde sa direction d'écriture.
  const others = otherFirstNames(conversation, me).map(isolate)
  const subtitle = group
    ? groupSubtitle(others, conversation.left, names.format.bind(names), t('you'), t('youAlone'))
    : counterpart?.deleted === true
      ? ''
      : `@${counterpart?.username ?? ''}`
  return (
    <section aria-label={title} className="flex min-h-0 flex-1 flex-col">
      <header
        className={`flex min-h-16 items-center border-b border-line bg-surface py-2 ${HEADER[variant]}`}
      >
        {variant === 'small' && (
          <button
            type="button"
            aria-label={t('back')}
            onClick={onBack}
            className="grid size-11 flex-none place-items-center rounded-[10px] text-ink-2"
          >
            <BackIcon />
          </button>
        )}
        <ConversationAvatar conversation={conversation} me={me} size={40} />
        <div
          className={`flex min-w-0 flex-1 flex-col gap-px ${variant === 'small' ? 'px-1' : 'px-1.5 py-1'}`}
        >
          <h2 className="m-0 truncate fs-[16px] font-bold">{title}</h2>
          <span className={`truncate fs-[12px] text-ink-3 ${group ? '' : 'font-mono'}`}>
            {subtitle}
          </span>
        </div>
        <KeyPill
          me={me}
          conversation={conversation}
          small={variant === 'small'}
          open={securityOpen}
          onCompare={onCompare}
          buttonRef={securityRef}
        />
        {group && (
          <button
            type="button"
            ref={infoRef}
            aria-label={t('info')}
            aria-expanded={infoOpen}
            onClick={onToggleInfo}
            className={`grid size-11 flex-none place-items-center rounded-[10px] ${infoOpen ? 'bg-accent-soft text-accent-text' : 'text-ink-2'}`}
          >
            <InfoIcon />
          </button>
        )}
      </header>
      {/* KEY-41 : une autre conversation remonte le fil et le composeur ; textes et brouillon de la précédente partent. */}
      <OpenConversation
        key={conversation.id}
        me={me}
        conversation={conversation}
        title={title}
        variant={variant}
        onCompare={onCompare}
      />
    </section>
  )
}

/** Marges de l'en-tête : Conv-Ordinateur, Conv-Tablette, Conv-Telephone-Fil. */
const HEADER: Record<ConversationPanelProps['variant'], string> = {
  large: 'gap-2.5 pr-3 pl-4',
  medium: 'gap-2.5 pr-2 pl-3.5',
  small: 'gap-1.5 pr-2.5 pl-1',
}

/**
 * CNV-04, maquette Conv-Ordinateur (« Camille, Mathis, Inès et vous ») ; constat 12 de l'audit fonctionnel : seul,
 * « Vous » ; ancien membre (CNV-07), les membres restants seulement, comme le compte des infos du groupe.
 */
function groupSubtitle(
  others: readonly string[],
  left: boolean,
  format: (list: readonly string[]) => string,
  you: string,
  youAlone: string,
): string {
  if (left) {
    return format(others)
  }
  return others.length === 0 ? youAlone : format([...others, you])
}
