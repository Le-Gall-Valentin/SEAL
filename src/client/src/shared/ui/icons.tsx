import type { ReactNode } from 'react'

/** Taille et trait d'un pictogramme : chaque écran de la maquette les règle, le tracé reste le même. */
interface IconProps {
  readonly size?: number
  readonly strokeWidth?: number
  readonly className?: string
}

function StrokeIcon({
  size,
  strokeWidth,
  className,
  children,
}: Required<Pick<IconProps, 'size' | 'strokeWidth'>> & {
  readonly className: string | undefined
  readonly children: ReactNode
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  )
}

/** « + » de « Nouvelle conversation » et des options du sélecteur (Conv-Ordinateur, Nouvelle-Conversation, Etats). */
export function PlusIcon({ size = 18, strokeWidth = 1.8, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M12 5v14M5 12h14" />
    </StrokeIcon>
  )
}

/** Loupe des champs de recherche (Conv-Ordinateur, Nouvelle-Conversation, Amis-Ordinateur). */
export function SearchIcon({ size = 18, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.3-4.3" />
    </StrokeIcon>
  )
}

/** Croix de « Fermer », « Retirer » et « Effacer la recherche » (Conv-Ordinateur, Nouvelle-Conversation, Etats). */
export function CrossIcon({ size = 20, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </StrokeIcon>
  )
}

/**
 * Clé de l'alerte d'une clé modifiée (Conv-Ordinateur, Securite-Ordinateur ; KEY-51, KEY-52), et de « Se déconnecter
 * et effacer les clés de cet appareil » avec Dialogue-Effacer-Cles (KEY-42, ADR 0054 décision 1).
 */
export function KeyIcon({ size = 18, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8.5-8.5M16.5 6.5L19 9M14 9l2 2" />
    </StrokeIcon>
  )
}

/** Copie d'une empreinte (Parametres-Tablette, Securite-Ordinateur ; KEY-10, KEY-52). */
export function CopyIcon({ size = 18, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </StrokeIcon>
  )
}

/** « Afficher le QR » d'une empreinte (Parametres-Tablette, Securite-Ordinateur ; KEY-53, ADR 0059). */
export function QrIcon({ size = 18, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2.5v2.5M20 14v.01M14 20h.01M17 20h3v-3" />
    </StrokeIcon>
  )
}

/** « Scanner le QR » d'un contact et l'absence de caméra (Securite-Ordinateur, Confiance-Cles ; KEY-53). */
export function CameraIcon({ size = 18, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <path d="M4.5 8.5A1.5 1.5 0 0 1 6 7h2l1.5-2h5L16 7h2a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 18 19H6a1.5 1.5 0 0 1-1.5-1.5z" />
      <circle cx="12" cy="12.5" r="3.2" />
    </StrokeIcon>
  )
}

/** Échec ou refus : un cercle et un point d'exclamation (Alert, issues de Confiance-Cles). */
export function AlertIcon({ size = 18, strokeWidth = 1.7, className }: IconProps) {
  return (
    <StrokeIcon size={size} strokeWidth={strokeWidth} className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5.2M12 16.2h.01" />
    </StrokeIcon>
  )
}
