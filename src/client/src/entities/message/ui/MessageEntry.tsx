import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { LockIcon, Sceau, type SceauVariant } from '@/shared/ui'
import { messageMessages } from '../i18n'
import type { MessageStatus } from '../model/receptionRules'
import { clockLabel, type SealState, sealOf } from '../model/thread'
import type { MessageView } from '../model/verifyIncoming'

interface MessageEntryProps {
  readonly view: MessageView
  /** Message vérifié de l'utilisateur : bulle à droite. */
  readonly mine: boolean
  /** Premier et dernier message de son groupe : forme de la bulle (maquette Conv-Ordinateur). */
  readonly first: boolean
  readonly last: boolean
  /** Nom de l'auteur, en tête du groupe d'un autre membre, dans un groupe. */
  readonly author?: string | undefined
  /** Prénom de l'auteur vérifié, pour l'explication ambre ; absent pour un ancien membre. */
  readonly senderName?: string | undefined
  /** Identifiant de l'émetteur annoncé par l'enveloppe, s'il est membre (ADR 0048, décision 8). */
  readonly claimedUsername?: string | undefined
  /** `gap` : du message précédent du même auteur à celui-ci. */
  readonly gap?: { readonly from: number; readonly to: number } | null | undefined
  /** Ordinateur, tablette ou téléphone : le bloc rouge du téléphone est plus large (Conv-Telephone-Fil). */
  readonly variant?: 'large' | 'medium' | 'small' | undefined
}

const SCEAU: Record<SealState, SceauVariant> = {
  verifie: 'verified',
  attente: 'pending',
  modifiee: 'changed',
  echec: 'failed',
}

/**
 * CDC 7.7, maquettes Etats-Securite et Conv-Ordinateur : un message du fil selon son état. Échec fermé : en attente,
 * refusé ou illisible, le corps n'est jamais rendu, même s'il était fourni. Le texte est brut, sans lien (SEC-02).
 */
export function MessageEntry(props: MessageEntryProps) {
  const { view } = props
  switch (view.status) {
    case 'signature_invalid':
    case 'integrity_failed':
      return <RefusedMessage status={view.status} at={view.serverReceivedAt} {...props} />
    case 'undecryptable':
      return <UnreadableMessage at={view.serverReceivedAt} />
    case 'pending':
      return <Bubble {...props} body={null} />
    case 'replayed':
    case 'gap':
    case 'clock_skew':
    case 'recipients_mismatch':
      return (
        <>
          <AnomalyWarning status={view.status} {...props} />
          <Bubble {...props} body={view.body} />
        </>
      )
    case 'verified':
    case 'key_changed':
      return <Bubble {...props} body={view.body} />
  }
}

/** Forme de la bulle (maquette Conv-Ordinateur) : coin replié sur le premier message d'un groupe. */
const RADIUS = {
  mine: {
    firstLast: 'rounded-[16px_0_16px_16px]',
    first: 'rounded-[16px_0_4px_16px]',
    last: 'rounded-[16px_4px_16px_16px]',
    middle: 'rounded-[16px_4px_4px_16px]',
  },
  theirs: {
    firstLast: 'rounded-[0_16px_16px_16px]',
    first: 'rounded-[0_16px_16px_4px]',
    last: 'rounded-[4px_16px_16px_16px]',
    middle: 'rounded-[4px_16px_16px_4px]',
  },
} as const

function shapeOf(first: boolean, last: boolean): keyof (typeof RADIUS)['mine'] {
  return first ? (last ? 'firstLast' : 'first') : last ? 'last' : 'middle'
}

function Bubble({
  view,
  mine,
  first,
  last,
  author,
  body,
}: MessageEntryProps & { readonly body: string | null }) {
  const seal = sealOf(view.status)
  const side = mine ? 'mine' : 'theirs'
  const clip = first ? (mine ? 'bubble-clip-out' : 'bubble-clip-in') : ''
  return (
    <div className={`max-w-full bubble-edge ${mine ? 'self-end' : 'self-start'}`}>
      <div
        className={`relative box-border max-w-full px-3 pb-1.5 text-[15px] leading-[1.42] ${body === null ? 'pt-2.5' : 'pt-2'} ${mine ? 'bg-bubble-out' : 'bg-bubble-in'} ${RADIUS[side][shapeOf(first, last)]} ${clip}`}
      >
        {first && (
          <span
            aria-hidden="true"
            className={`absolute top-0 size-2.75 ${
              mine ? 'right-0 bubble-fold-out' : 'left-0 bubble-fold-in'
            }`}
          />
        )}
        {author !== undefined && body !== null && (
          <span className="mb-px block text-[12px] font-bold text-accent-text">{author}</span>
        )}
        {body === null ? (
          <>
            <span
              aria-hidden="true"
              className="block h-2.5 w-42 max-w-full rounded-[5px] bg-sunken"
            />
            <span
              aria-hidden="true"
              className="mt-1.75 block h-2.5 w-28 max-w-full rounded-[5px] bg-sunken"
            />
          </>
        ) : (
          <span dir="auto" className="break-words whitespace-pre-wrap">
            {body}
          </span>
        )}
        <span
          className={`flex items-center justify-end gap-1.25 text-[11.5px] whitespace-nowrap text-ink-3 ${body === null ? 'mt-1.5' : 'mt-0.5'}`}
        >
          {clockLabel(view.serverReceivedAt)}
          {seal !== null && <Sceau variant={SCEAU[seal]} size={13} />}
        </span>
      </div>
    </div>
  )
}

type Anomaly = Extract<MessageStatus, 'replayed' | 'gap' | 'clock_skew' | 'recipients_mismatch'>

const ANOMALY = {
  replayed: { title: 'replayedTitle', text: 'replayedText', anonymous: 'replayedTextAnonymous' },
  gap: { title: 'gapTitle', text: 'gapText', anonymous: 'gapTextAnonymous' },
  clock_skew: {
    title: 'clockSkewTitle',
    text: 'clockSkewText',
    anonymous: 'clockSkewTextAnonymous',
  },
  recipients_mismatch: {
    title: 'recipientsTitle',
    text: 'recipientsText',
    anonymous: 'recipientsTextAnonymous',
  },
} as const

/** CDC 7.7, maquette Etats-Securite : avertissement ambre et son explication, au-dessus de la bulle. */
function AnomalyWarning({
  status,
  view,
  mine,
  senderName,
  gap,
}: MessageEntryProps & { readonly status: Anomaly }) {
  const t = useMessages(messageMessages)
  const keys = ANOMALY[status]
  const title = t(keys.title)
  const bounds = gap ?? { from: view.serverReceivedAt, to: view.serverReceivedAt }
  const params = {
    name: isolate(senderName ?? ''),
    from: clockLabel(bounds.from),
    to: clockLabel(bounds.to),
  }
  return (
    <div
      role="group"
      aria-label={title}
      className={`box-border flex max-w-full flex-col gap-0.75 rounded-xl border border-warning-line bg-warning-soft px-3 py-2.25 text-[12.5px] leading-[1.4] ${mine ? 'self-end' : 'self-start'}`}
    >
      <span className="text-[13px] font-bold text-warning">{title}</span>
      <span className="text-ink-2">
        {senderName === undefined ? t(keys.anonymous, params) : t(keys.text, params)}
      </span>
    </div>
  )
}

/** CDC 7.7, maquette Etats-Securite : signature invalide ou message altéré, rouge, contenu masqué. */
/** Bloc rouge : Etats-Securite (ordinateur, tablette) ; Conv-Telephone-Fil, plus large et plus aéré. */
const REFUSED = {
  regular: {
    box: 'max-w-full gap-1.25 rounded-[4px_14px_14px_14px] px-3 py-2.5 text-[12.5px]',
    title: 'gap-1.5 text-[13px]',
  },
  roomy: {
    box: 'max-w-[88%] gap-1.5 rounded-[4px_16px_16px_16px] px-3.5 py-3 text-[13px]',
    title: 'gap-2 text-[14px]',
  },
} as const

function RefusedMessage({
  status,
  at,
  claimedUsername,
  variant = 'large',
}: MessageEntryProps & {
  readonly status: 'signature_invalid' | 'integrity_failed'
  readonly at: number
}) {
  const t = useMessages(messageMessages)
  const roomy = variant === 'small'
  const title = status === 'signature_invalid' ? t('signatureInvalidTitle') : t('integrityTitle')
  return (
    <div
      role="group"
      aria-label={title}
      className={`box-border flex flex-col self-start border border-danger-line bg-danger-soft leading-[1.4] ${REFUSED[roomy ? 'roomy' : 'regular'].box}`}
    >
      <span
        className={`flex items-center font-bold text-danger ${REFUSED[roomy ? 'roomy' : 'regular'].title}`}
      >
        <Sceau variant="failed" size={roomy ? 16 : 14} decorative />
        {title}
      </span>
      <span className="text-ink-2">
        {status === 'integrity_failed' ? (
          t('integrityText')
        ) : claimedUsername === undefined ? (
          t('signatureInvalidUnknown')
        ) : (
          <>
            {t('signatureInvalidBefore')}
            <span className="font-mono text-[12px]">{isolate(`@${claimedUsername}`)}</span>
            {t('signatureInvalidAfter')}
          </>
        )}
      </span>
      <span className="self-end text-[11.5px] text-ink-3">
        {t('hiddenAt', { time: clockLabel(at) })}
      </span>
    </div>
  )
}

/** CDC 7.7, maquette Etats-Securite : aucune clé utilisable ici, gris, sans sceau. */
function UnreadableMessage({ at }: { readonly at: number }) {
  const t = useMessages(messageMessages)
  return (
    <div className="box-border flex max-w-full items-center gap-2 self-start rounded-[4px_14px_14px_14px] bg-sunken px-3 py-2.25 text-[13.5px] text-ink-3 italic inset-ring inset-ring-line">
      <LockIcon size={14} />
      <span>{t('undecryptable')}</span>
      <span className="text-[11.5px] not-italic">{clockLabel(at)}</span>
    </div>
  )
}
