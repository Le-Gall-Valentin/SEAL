import type { ReactNode } from 'react'
import { PersonPlusIcon } from '@/features/send-friend-request'

/** Amis-Tablette, Amis-Telephone (ADR 0038, point 4) : le bouton rond qui ouvre la feuille « Ajouter un ami ». */
export function AddFriendButton({
  label,
  expanded,
  onClick,
}: {
  readonly label: string
  readonly expanded: boolean
  readonly onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full bg-accent text-on-accent hover:bg-accent-hover"
    >
      <PersonPlusIcon />
    </button>
  )
}

/** Amis-Ordinateur (ADR 0038) : dès 1024 px, l'aside « Ajouter un ami », collé en haut de l'écran. */
export function AddFriendAside({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <aside aria-label={title} className="sticky top-4 w-88 flex-none">
      <section className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-5 inset-ring inset-ring-line">
        <h2 className="m-0 text-[16px] font-bold">{title}</h2>
        {children}
      </section>
    </aside>
  )
}
