import { type RefObject, useEffect, useRef } from 'react'

/**
 * FRD-11, FRD-12, GRP-03, GRP-04, WCAG 2.4.3 : l'élément qui avait le focus disparaît avec l'action d'une confirmation (ligne retirée, bloquée) ; le
 * focus passe alors à `target` (un titre) une fois la confirmation fermée, car l'écran reste inerte tant que la fenêtre
 * modale est ouverte (ses effets, ceux d'un enfant, la ferment avant celui-ci). `closed(done)` dit, à la fermeture,
 * si le focus doit partir ; `anyOpen` vaut vrai tant qu'une confirmation est ouverte.
 */
export function useFocusAfterClose(anyOpen: boolean): {
  readonly target: RefObject<HTMLHeadingElement | null>
  readonly closed: (done: boolean) => void
} {
  const target = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)
  useEffect(() => {
    if (!anyOpen && pending.current) {
      pending.current = false
      target.current?.focus()
    }
  }, [anyOpen])
  return {
    target,
    closed: (done) => {
      pending.current = done
    },
  }
}
