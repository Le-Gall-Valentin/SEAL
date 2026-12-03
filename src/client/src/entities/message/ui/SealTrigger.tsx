import { type RefObject, useEffect, useId, useRef, useState } from 'react'
import { Sceau } from '@/shared/ui'

/** Maquette Signes : l'état de la carte « Message scellé » d'une bulle, et le sceau qui l'ouvre. */
export interface SealCard {
  readonly open: boolean
  readonly toggle: () => void
  readonly detailsId: string
  readonly trigger: RefObject<HTMLButtonElement | null>
}

/** WCAG 2.1.2 : Échap ferme la carte ouverte, où que soit le focus, et le rend au sceau. */
export function useSealCard(): SealCard {
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) {
      return
    }
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    globalThis.document.addEventListener('keydown', close)
    return () => {
      globalThis.document.removeEventListener('keydown', close)
    }
  }, [open])
  return {
    open,
    toggle: () => {
      setOpen((value) => !value)
    },
    detailsId,
    trigger,
  }
}

interface SealTriggerProps {
  readonly ref: RefObject<HTMLButtonElement | null>
  readonly open: boolean
  readonly detailsId: string
  readonly onToggle: () => void
  /** La bulle est la sienne : l'anneau se détache sur son fond (maquette Signes). */
  readonly mine: boolean
}

/** Maquette Signes, NR-06 : le sceau vérifié, bouton de la carte ; ouvert, il est cerclé de l'accent. */
export function SealTrigger({ ref, open, detailsId, onToggle, mine }: SealTriggerProps) {
  const ring = mine
    ? 'shadow-[0_0_0_2px_var(--bubble-out),0_0_0_4px_var(--accent)]'
    : 'shadow-[0_0_0_2px_var(--bubble-in),0_0_0_4px_var(--accent)]'
  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={open}
      aria-controls={open ? detailsId : undefined}
      onClick={onToggle}
      className={`inline-flex cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${open ? ring : ''}`}
    >
      <Sceau variant="verified" size={13} />
    </button>
  )
}
