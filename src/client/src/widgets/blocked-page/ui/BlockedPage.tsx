import type { ReactNode } from 'react'
import { LogoutButton } from '@/features/logout'
import { StateCard, StatePage } from '@/shared/ui'

/**
 * KEY-11, KEY-15, KEY-33 : SEAL bloqué, avec la déconnexion pour issue, pour ne pas laisser la session ouverte derrière
 * le blocage (ADR 0027 point 1, ADR 0029 point 5, ADR 0059 décision 7). Chaque page apporte ses textes, et au besoin
 * une première action placée avant la déconnexion (ADR 0061, décision 6).
 */
export function BlockedPage({
  title,
  text,
  firstAction,
}: {
  readonly title: string
  readonly text: string
  readonly firstAction?: ReactNode
}) {
  return (
    <StatePage>
      <StateCard
        heading="h1"
        title={title}
        text={text}
        actions={
          firstAction === undefined ? (
            <LogoutButton variant="outlined" />
          ) : (
            // Deux issues : l'une sous l'autre, chacune sur une ligne.
            <div className="flex flex-col items-start gap-2">
              {firstAction}
              <LogoutButton variant="outlined" />
            </div>
          )
        }
      />
    </StatePage>
  )
}
