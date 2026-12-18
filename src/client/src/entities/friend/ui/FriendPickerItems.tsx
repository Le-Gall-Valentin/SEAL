import { initialsOf } from '@/entities/account/@x/friend'
import { Avatar, CrossIcon, PlusIcon } from '@/shared/ui'
import { tintOf } from '../model/friends'
import type { Friend, MatchRange, RankedFriend } from '../model/friendPicker'

/** FRD-20, Nouvelle-Conversation : un ami choisi, en jeton, avec son bouton de retrait. */
export function SelectedFriend({
  friend,
  removeLabel,
  onRemove,
}: {
  readonly friend: Friend
  readonly removeLabel: string
  readonly onRemove: () => void
}) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-soft pr-0.5 pl-1 text-[13px] font-medium">
      <Avatar initials={initialsOf(friend.displayName)} tint={tintOf(friend.userId)} size={24} />
      {/* ACC-03 : des marques combinantes empilées restent dans le jeton. */}
      <span className="min-w-0 truncate">{friend.displayName}</span>
      <button
        type="button"
        aria-label={removeLabel}
        onClick={onRemove}
        className="grid size-7 place-items-center rounded-full text-ink-2 hover:bg-accent-soft-2"
      >
        <CrossIcon size={14} strokeWidth={2} />
      </button>
    </span>
  )
}

/** FRD-20, Nouvelle-Conversation : « Meilleurs résultats », puis la liste des propositions, l'active en surbrillance. */
export function FriendOptions({
  id,
  title,
  label,
  ranked,
  activeIndex,
  optionId,
  onChoose,
}: {
  readonly id: string
  readonly title: string
  readonly label: string
  readonly ranked: readonly RankedFriend[]
  readonly activeIndex: number
  readonly optionId: (index: number) => string
  readonly onChoose: (friend: Friend) => void
}) {
  return (
    <>
      <span className="px-2 pt-1.5 pb-0.5 text-[11px] font-bold tracking-[0.08em] text-ink-3 uppercase">
        {title}
      </span>
      <ul id={id} role="listbox" aria-label={label} className="flex flex-col gap-0.5">
        {ranked.map(({ friend, usernameMatch, nameMatch }, index) => (
          <FriendOption
            key={friend.userId}
            id={optionId(index)}
            friend={friend}
            usernameMatch={usernameMatch}
            nameMatch={nameMatch}
            active={index === activeIndex}
            onChoose={() => {
              onChoose(friend)
            }}
          />
        ))}
      </ul>
    </>
  )
}

/** FRD-20, 10.3 (étape 4) : une proposition de la liste, la partie qui correspond surlignée. */
function FriendOption({
  id,
  friend,
  usernameMatch,
  nameMatch,
  active,
  onChoose,
}: {
  readonly id: string
  readonly friend: Friend
  readonly usernameMatch: MatchRange | null
  readonly nameMatch: MatchRange | null
  readonly active: boolean
  readonly onChoose: () => void
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      onMouseDown={(event) => {
        // Combobox WAI-ARIA : le clavier passe par la saisie (aria-activedescendant) ; à la souris, l'option
        // se choisit à l'appui, sans prendre le focus, pour que la navigation au clavier continue.
        event.preventDefault()
        onChoose()
      }}
      className={`flex min-h-13 cursor-pointer items-center gap-3 rounded-[10px] px-2 py-1.5 ${
        active ? 'bg-accent-soft inset-ring inset-ring-accent/25' : 'hover:bg-sunken'
      }`}
    >
      <Avatar initials={initialsOf(friend.displayName)} tint={tintOf(friend.userId)} size={36} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">
          <Highlighted text={friend.displayName} range={nameMatch} />
        </span>
        <span className="truncate font-mono text-[12px] text-ink-3">
          @<Highlighted text={friend.username} range={usernameMatch} />
        </span>
      </span>
      {active ? <PlusIcon strokeWidth={1.7} className="flex-none text-ink-3" /> : null}
    </li>
  )
}

/** 10.3, étape 4 : la partie qui correspond à la saisie, surlignée dans le texte affiché. */
function Highlighted({
  text,
  range,
}: {
  readonly text: string
  readonly range: MatchRange | null
}) {
  if (range === null) {
    return text
  }
  const [start, end] = range
  return (
    <>
      {text.slice(0, start)}
      <mark className="rounded-[3px] bg-accent-soft-2 text-inherit">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  )
}
