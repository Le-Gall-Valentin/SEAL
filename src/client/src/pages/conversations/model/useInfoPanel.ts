import { type RefObject, useRef, useState } from 'react'

/**
 * GRP-03, Conv-Ordinateur et Conv-Tablette : les infos du groupe. Sur ordinateur, un aside ouvert d'emblée, que le
 * panneau de sécurité remplace (KEY-52, ADR 0054 décision 6) ; ailleurs, un tiroir ouvert à la demande, pour la
 * conversation où il a été ouvert : en changer le referme.
 */
export function useInfoPanel(
  large: boolean,
  conversationId: string | undefined,
  security: { readonly open: boolean; readonly dismiss: () => void },
): {
  readonly open: boolean
  /** Sur ordinateur : l'aside a sa place (ni fermé, ni remplacé par le panneau de sécurité). */
  readonly asideShown: boolean
  readonly buttonRef: RefObject<HTMLButtonElement | null>
  readonly toggle: () => void
  readonly close: () => void
  readonly closeDrawer: () => void
} {
  const [asideOpen, setAsideOpen] = useState(true)
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const asideShown = asideOpen && !security.open
  const open = large ? asideShown : drawerId !== null && drawerId === conversationId
  return {
    open,
    asideShown,
    buttonRef,
    toggle: () => {
      // Sur ordinateur, les infos remplacent le panneau de sécurité ouvert à leur place.
      if (security.open) {
        security.dismiss()
        if (large) {
          setAsideOpen(true)
          return
        }
      }
      if (large) {
        setAsideOpen((shown) => !shown)
      } else {
        setDrawerId(open ? null : (conversationId ?? null))
      }
    },
    close: () => {
      if (large) {
        setAsideOpen(false)
        // WCAG 2.4.3 : l'aside qui avait le focus disparaît ; il revient au bouton qui le rouvre.
        buttonRef.current?.focus()
      } else {
        // Le tiroir modal rend lui-même le focus à son déclencheur en se fermant.
        setDrawerId(null)
      }
    },
    closeDrawer: () => {
      setDrawerId(null)
    },
  }
}
