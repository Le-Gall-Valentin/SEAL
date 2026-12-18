import { type RefObject, useEffect, useRef } from 'react'

/**
 * WCAG 2.4.3 : après un départ du groupe, le focus va au titre de la liste, une fois la conversation fermée.
 * `focusListTitleOnClose` le demande ; il se donne quand plus aucune conversation n'est ouverte.
 */
export function useListTitleFocus(selectedId: string | null): {
  readonly listTitle: RefObject<HTMLHeadingElement | null>
  readonly focusListTitleOnClose: () => void
} {
  const listTitle = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)
  useEffect(() => {
    if (selectedId === null && pending.current) {
      pending.current = false
      listTitle.current?.focus()
    }
  }, [selectedId])
  return {
    listTitle,
    focusListTitleOnClose: () => {
      pending.current = true
    },
  }
}
