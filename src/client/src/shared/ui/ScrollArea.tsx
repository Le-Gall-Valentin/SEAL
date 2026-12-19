import type { ReactNode } from 'react'

/**
 * ADR 0062 (décision 2) : la zone d'un écran qui défile seule dans le cadre à hauteur d'écran de la coque ;
 * `className` y ajoute la mise en page de son contenu.
 */
export function ScrollArea({
  children,
  className = '',
}: {
  readonly children: ReactNode
  readonly className?: string
}) {
  return <div className={`min-h-0 flex-1 overflow-y-auto ${className}`}>{children}</div>
}
