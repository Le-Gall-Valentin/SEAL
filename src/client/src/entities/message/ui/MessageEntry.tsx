import { Sceau, type SceauVariant } from '@/shared/ui'
import { clockLabel, type SealState, sealOf } from '../model/thread'
import { AnomalyWarning } from './AnomalyWarning'
import { RefusedMessage, UnreadableMessage } from './HiddenMessage'
import type { MessageEntryProps } from './messageEntryProps'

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
