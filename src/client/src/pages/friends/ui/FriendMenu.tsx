import { useEffect, useId, useRef, useState } from 'react'
import type { Friend } from '@/entities/friend'
import { useMessages } from '@/shared/i18n'
import { friendsPageMessages } from '../i18n'
import { BlockIcon, MessageIcon, MoreIcon, PersonMinusIcon } from './icons'

interface FriendMenuProps {
  readonly friend: Friend
  readonly onMessage: (friend: Friend) => void
  readonly onRemove: (friend: Friend) => void
  readonly onBlock: (friend: Friend) => void
}

const ITEM =
  'flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[15px] hover:bg-sunken focus:bg-sunken focus:outline-none focus-visible:inset-ring-2 focus-visible:inset-ring-accent'

/**
 * Menu « Plus d’actions » d'une ligne (Amis-Ordinateur) : « Envoyer un message » (CNV-01, ADR 0041), « Retirer des
 * amis » et « Bloquer » (FRD-12, ADR 0056) ; « Voir le profil » attend son lot (ADR 0038, point 3). Clavier : le menu
 * prend le focus, les flèches passent d'une entrée à l'autre, Début et Fin vont aux extrémités, Échap le ferme et le
 * rend au bouton.
 */
export function FriendMenu({ friend, onMessage, onRemove, onBlock }: FriendMenuProps) {
  const t = useMessages(friendsPageMessages)
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const container = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) {
      return
    }
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const closeOutside = (event: MouseEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', closeOutside)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
    }
  }, [open])
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const name = friend.displayName
  return (
    <div ref={container} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={t('moreActions', { name })}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setOpen((wasOpen) => !wasOpen)
        }}
        className={`grid size-11 place-items-center rounded-[10px] ${open ? 'bg-accent-soft text-accent-text' : 'text-ink-2 hover:bg-sunken'}`}
      >
        <MoreIcon />
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          tabIndex={-1}
          aria-label={t('actions', { name })}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              close()
            } else if (event.key === 'Tab') {
              setOpen(false)
            } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
              event.preventDefault()
              const items = [
                ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
              ]
              const at = items.findIndex((item) => item === document.activeElement)
              const last = items.length - 1
              const step = event.key === 'ArrowDown' ? 1 : -1
              // Focus sur le menu lui-même (at = -1) : Flèche bas va à la première entrée, Flèche haut à la dernière.
              const next =
                event.key === 'Home' || (at === -1 && step === 1)
                  ? 0
                  : event.key === 'End' || at === -1
                    ? last
                    : (at + step + items.length) % items.length
              items[next]?.focus()
            }
          }}
          className="absolute top-12 right-0 z-10 w-62 rounded-[14px] bg-raised p-1.5 shadow-dialog inset-ring inset-ring-line"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              onMessage(friend)
            }}
            className={`${ITEM} text-ink`}
          >
            <MessageIcon />
            {t('message')}
          </button>
          {/* Amis-Ordinateur : un trait sépare les actions qui touchent à l'amitié. */}
          <span role="separator" className="mx-2 my-1 block h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              // WCAG 2.4.3 : le focus revient au bouton avant la confirmation, qui le lui rendra.
              close()
              onRemove(friend)
            }}
            className={`${ITEM} text-ink`}
          >
            <PersonMinusIcon />
            {t('remove')}
          </button>
          {/* FRD-12 : Amis-Ordinateur, en --danger. */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              onBlock(friend)
            }}
            className={`${ITEM} text-danger`}
          >
            <BlockIcon />
            {t('block')}
          </button>
        </div>
      )}
    </div>
  )
}
