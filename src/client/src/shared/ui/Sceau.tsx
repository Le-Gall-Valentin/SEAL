import { useMessages } from '@/shared/i18n'
import { brandMessages } from './brandMessages'
import { SEAL_PATH } from './sealPath'

const SIZES = {
  8: 'size-2',
  10: 'size-2.5',
  13: 'size-3.25',
  14: 'size-3.5',
  16: 'size-4',
  18: 'size-4.5',
} as const

/** États du composant Sceau de la maquette : vérifié, en attente, clé modifiée (ambre), échec (CDC 7.7). */
export type SceauVariant = 'verified' | 'pending' | 'changed' | 'failed'

const LABELS = {
  verified: 'sealVerified',
  pending: 'sealPending',
  changed: 'sealChanged',
  failed: 'sealFailed',
} as const

interface SceauProps {
  readonly variant: SceauVariant
  readonly size: keyof typeof SIZES
  /**
   * ADR 0024, point 10 : sceau décoratif (logo, identifiant libre, sceau qui précède un libellé), masqué aux lecteurs
   * d'écran ; « Signature vérifiée » reste réservé aux signatures.
   */
  readonly decorative?: boolean
}

/** Sceau de vérification de la maquette (composant Sceau), aux couleurs du thème. */
export function Sceau({ variant, size, decorative = false }: SceauProps) {
  const t = useMessages(brandMessages)
  return (
    <svg
      viewBox="0 0 16 16"
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': t(LABELS[variant]) })}
      className={`block flex-none ${SIZES[size]}`}
    >
      <Marks variant={variant} />
    </svg>
  )
}

function Marks({ variant }: { readonly variant: SceauVariant }) {
  switch (variant) {
    case 'verified':
      return (
        <>
          <path d={SEAL_PATH} className="fill-accent" />
          <circle
            cx="8"
            cy="8"
            r="4.9"
            fill="none"
            strokeOpacity="0.35"
            strokeWidth="0.8"
            className="stroke-on-accent"
          />
          <path
            d="M5.5 8.1L7.2 9.8L10.6 6.3"
            fill="none"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-on-accent"
          />
        </>
      )
    case 'pending':
      return (
        <>
          <path
            d={SEAL_PATH}
            fill="none"
            strokeWidth="1.2"
            strokeDasharray="1.8 1.5"
            className="stroke-ink-3"
          />
          <circle cx="8" cy="8" r="1.4" className="fill-ink-3" />
        </>
      )
    case 'changed':
      return (
        <>
          <path d={SEAL_PATH} className="fill-warning" />
          <path
            d="M6.2 6.4a1.85 1.85 0 1 1 2.7 1.62c-.55.3-.9.7-.9 1.28v.3"
            fill="none"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-surface"
          />
          <circle cx="8" cy="11.35" r="0.95" className="fill-surface" />
        </>
      )
    case 'failed':
      return (
        <>
          <path d={SEAL_PATH} className="fill-danger" />
          <path d="M8 4.8V8.7" strokeWidth="1.8" strokeLinecap="round" className="stroke-surface" />
          <circle cx="8" cy="11.1" r="1.05" className="fill-surface" />
        </>
      )
  }
}
