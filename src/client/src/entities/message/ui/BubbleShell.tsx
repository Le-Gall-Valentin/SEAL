import type { ReactNode } from 'react'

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

/**
 * Maquette Conv-Ordinateur : la bulle d'un message (côté, forme, teinte, coin replié), partagée par le fil et par la file
 * d'envoi hors ligne (MSG-10) pour que leurs bulles restent identiques. `outside` suit la bulle, hors de son découpage.
 */
export function BubbleShell({
  mine,
  first,
  last,
  placeholder = false,
  outside,
  children,
}: {
  readonly mine: boolean
  readonly first: boolean
  readonly last: boolean
  /** Une bulle encore sans texte (déchiffrement en cours) a un peu plus d'air en haut. */
  readonly placeholder?: boolean
  readonly outside?: ReactNode
  readonly children: ReactNode
}) {
  const side = mine ? 'mine' : 'theirs'
  const clip = first ? (mine ? 'bubble-clip-out' : 'bubble-clip-in') : ''
  return (
    <div className={`relative max-w-full bubble-edge ${mine ? 'self-end' : 'self-start'}`}>
      <div
        className={`relative box-border max-w-full px-3 pb-1.5 text-[15px] leading-[1.42] ${placeholder ? 'pt-2.5' : 'pt-2'} ${mine ? 'bg-bubble-out' : 'bg-bubble-in'} ${RADIUS[side][shapeOf(first, last)]} ${clip}`}
      >
        {first && (
          <span
            aria-hidden="true"
            className={`absolute top-0 size-2.75 ${
              mine ? 'right-0 bubble-fold-out' : 'left-0 bubble-fold-in'
            }`}
          />
        )}
        {children}
      </div>
      {outside}
    </div>
  )
}
