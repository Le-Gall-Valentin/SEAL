import type { ReactNode } from 'react'
import { useDateStyle, useMessages } from '@/shared/i18n'
import { Sceau } from '@/shared/ui'
import { messageMessages } from '../i18n'
import { sealDateLabel } from '../model/thread'

interface SealDetailsProps {
  readonly id: string
  /** Sa bulle, à droite : la carte s'aligne sur son bord droit ; sinon sur le gauche, pour rester à l'écran. */
  readonly mine: boolean
  /** « Distribué » ou « Lu » suit le sceau : la flèche se décale vers lui. */
  readonly receiptShown: boolean
  /**
   * Identifiant de l'auteur vérifié, sans @ ; pour un ancien membre, celui de son certificat ; absent pour un compte
   * supprimé (ADR 0061, décision 3).
   */
  readonly authorUsername: string | undefined
  /** `serverReceivedAt` signé par le jeton d'horodatage (NR-03). */
  readonly receivedAt: number
  /** NR-06 : « Exporter une preuve », fourni par la tranche qui l'implémente (ADR 0049, décision 14). */
  readonly actions?: ReactNode
}

const ICON = {
  width: 14,
  height: 14,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

/** Maquette Signes : la carte « Message scellé » d'un message vérifié, ouverte depuis son sceau. */
export function SealDetails({
  id,
  mine,
  receiptShown,
  authorUsername,
  receivedAt,
  actions,
}: SealDetailsProps) {
  const t = useMessages(messageMessages)
  const style = useDateStyle()
  // Maquette Signes : la flèche sous la carte désigne le sceau, en bas à droite de la bulle.
  const arrow = mine
    ? receiptShown
      ? 'right-8.5'
      : 'right-3.25'
    : 'left-[min(calc(100%-25px),266px)]'
  return (
    <>
      <div
        id={id}
        role="group"
        aria-label={t('sealTitle')}
        className={`absolute bottom-full z-10 mb-2 box-border flex w-72.5 max-w-[calc(100vw-32px)] flex-col gap-1.75 rounded-xl bg-ink px-3.5 py-3 text-[13px] leading-[1.35] text-bg ${mine ? 'right-0' : 'left-0'}`}
      >
        <div className="flex items-center gap-2 text-[13.5px] font-[650]">
          <Sceau variant="verified" size={16} />
          {t('sealTitle')}
        </div>
        <div className="flex items-center gap-2">
          <svg {...ICON}>
            <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
            <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" />
          </svg>
          {t('sealEncrypted')}
        </div>
        <div className="flex items-center gap-2">
          <svg {...ICON}>
            <path d="M3.5 8.5l3 3 6-6.5" />
          </svg>
          {t('sealSignature')}
        </div>
        {authorUsername !== undefined && (
          <div className="flex items-center gap-2">
            <svg {...ICON}>
              <circle cx="8" cy="5.5" r="2.5" />
              <path d="M3 13.5c.8-2.4 2.7-3.5 5-3.5s4.2 1.1 5 3.5" />
            </svg>
            <span>
              {t('sealAuthor')}{' '}
              <span className="font-mono text-[12.5px] whitespace-nowrap">@{authorUsername}</span>
            </span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <svg {...ICON}>
            <circle cx="8" cy="8" r="5.8" />
            <path d="M8 4.8V8l2.2 1.5" />
          </svg>
          <span className="font-mono text-[12.5px]">{sealDateLabel(receivedAt, style)}</span>
        </div>
        {actions}
      </div>
      <span
        data-seal-arrow
        aria-hidden="true"
        className={`absolute bottom-full z-10 mb-0.75 size-3 rotate-45 bg-ink ${arrow}`}
      />
    </>
  )
}
