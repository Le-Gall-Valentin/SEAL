import type { ReactNode } from 'react'
import { ConversationAlert } from '@/entities/conversation'
import { LoadErrorState } from '@/shared/ui'

/** Largeur de la colonne de la liste : 340 px sur ordinateur, 300 px sur tablette, tout l'écran sur téléphone. */
const LIST_WIDTH = {
  large: 'w-85 flex-none border-r border-line',
  medium: 'w-75 flex-none border-r border-line',
  // Conv-Telephone-Liste : une ligne trop longue se tronque au lieu d'élargir l'écran.
  small: 'min-w-0 flex-1',
} as const

/**
 * CNV-04, CNV-06 (ADR 0041, point 4) : la colonne de la liste, avec l'alerte d'une conversation disparue au-dessus,
 * tant qu'aucune autre ne s'ouvre.
 */
export function ListColumn({
  variant,
  notice,
  children,
}: {
  readonly variant: keyof typeof LIST_WIDTH
  readonly notice: boolean
  readonly children: ReactNode
}) {
  return (
    <div className={`flex min-h-0 flex-col bg-surface ${LIST_WIDTH[variant]}`}>
      {notice && (
        <div className="px-4 pt-4">
          <ConversationAlert failure={{ kind: 'gone' }} />
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * A10 : un échec de lecture de la conversation autre qu'une disparition se réessaie ; sur téléphone (`backLabel`),
 * « Retour » mène à la liste.
 */
export function PanelFailure({
  backLabel,
  onRetry,
  onBack,
}: {
  readonly backLabel: string | undefined
  readonly onRetry: () => void
  readonly onBack: () => void
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
      <LoadErrorState heading="h2" onRetry={onRetry} />
      {backLabel !== undefined && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-11 items-center rounded-[10px] bg-surface px-4 text-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong"
        >
          {backLabel}
        </button>
      )}
    </div>
  )
}
