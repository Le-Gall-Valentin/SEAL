import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { isolate, useClock } from '@/shared/lib'
import { LoadErrorState, SearchIcon } from '@/shared/ui'
import { friendMessages } from '../i18n'
import { type Friend, rankFriends } from '../model/friendPicker'
import { FriendOptions, SelectedFriend } from './FriendPickerItems'

interface FriendPickerProps {
  /** Intitulé de la zone, qui nomme aussi la saisie (« Membres »). */
  readonly label: string
  /** Intitulé lu mais caché, quand l'écran le montre déjà ailleurs (« Message direct » du sélecteur segmenté). */
  readonly labelHidden?: boolean
  readonly friends: readonly Friend[]
  readonly selected: readonly Friend[]
  /** Comptes déjà membres, jamais proposés (10.3, étape 2). */
  readonly exclude: ReadonlySet<string>
  /** Taille maximale de la sélection : 1 pour une directe, les places restantes d'un groupe sinon (GRP-01). */
  readonly max: number
  readonly onSelect: (friend: Friend) => void
  readonly onRemove: (friend: Friend) => void
  /** Liste d'amis en lecture, ou en échec : rien n'est affirmé tant qu'elle n'est pas lue (A10). */
  readonly loading?: boolean
  readonly failed?: boolean
  readonly onRetry?: () => void
}

/** Saisie de 64 caractères au plus, comme la recherche d'Amis : un identifiant ou un nom affiché tient en dessous. */
const QUERY_MAX_LENGTH = 64

/**
 * FRD-20, maquette Nouvelle-Conversation : sélecteur d'amis au clavier (↑ ↓, Entrée, Échap), calculé sur la liste
 * d'amis chargée ; la saisie ne part jamais au serveur (10.3). Échap vide la saisie, puis ferme la liste, et ne laisse
 * le dialogue parent se fermer qu'au troisième appui (ADR 0041).
 */
export function FriendPicker({
  label,
  labelHidden = false,
  friends,
  selected,
  exclude,
  max,
  onSelect,
  onRemove,
  loading = false,
  failed = false,
  onRetry,
}: FriendPickerProps) {
  const t = useMessages(friendMessages)
  const clock = useClock()
  const labelId = useId()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(true)
  const [active, setActive] = useState(0)

  const full = selected.length >= max
  const excluded = new Set([...exclude, ...selected.map((friend) => friend.userId)])
  const ranked = rankFriends(friends, query, excluded, new Date(clock.now()))
  const activeIndex = Math.min(active, Math.max(0, ranked.length - 1))
  const showList = open && !full && ranked.length > 0
  // ADR 0041 (point 4) : des amis, mais tous déjà membres ; rien à proposer.
  const allExcluded = friends.length > 0 && friends.every((friend) => exclude.has(friend.userId))
  const noMatch =
    !loading && !failed && !allExcluded && open && !full && query !== '' && ranked.length === 0
  const optionId = (index: number) => `${listId}-${String(index)}`

  function choose(friend: Friend) {
    onSelect(friend)
    setQuery('')
    setActive(0)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setOpen(true)
        setActive(Math.min(Math.max(activeIndex + step, 0), Math.max(0, ranked.length - 1)))
        return
      }
      case 'Enter': {
        // Sans liste, Entrée garde son rôle : elle envoie le formulaire (« Ouvrir la conversation »).
        const chosen = showList ? ranked[activeIndex] : undefined
        if (chosen) {
          event.preventDefault()
          choose(chosen.friend)
        }
        return
      }
      case 'Escape':
        // Sans saisie ni liste affichée, Échap n'a rien à effacer : il revient au dialogue parent.
        if (query !== '' || showList) {
          // Le dialogue parent se ferme sur l'annulation que déclenche Échap : on la retient tant qu'il reste à effacer.
          event.preventDefault()
          event.stopPropagation()
          if (query === '') {
            setOpen(false)
          } else {
            setQuery('')
            setActive(0)
          }
        }
        return
      default:
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span
        id={labelId}
        className={`fs-[12px] font-bold tracking-[0.08em] text-ink-3 uppercase ${labelHidden ? 'sr-only' : ''}`}
      >
        {label}
      </span>
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-[10px] bg-surface px-2 py-1.5 inset-ring inset-ring-line-strong focus-within:ring-3 focus-within:ring-focus-glow focus-within:inset-ring-accent">
        {selected.map((friend) => (
          <SelectedFriend
            key={friend.userId}
            friend={friend}
            removeLabel={t('pickerRemove', { name: isolate(friend.displayName) })}
            onRemove={() => {
              onRemove(friend)
              // WCAG 2.4.3 : le jeton qui avait le focus disparaît ; il revient à la saisie.
              inputRef.current?.focus()
            }}
          />
        ))}
        <span className="inline-flex h-8 min-w-25 flex-1 items-center gap-1.5">
          <SearchIcon className="flex-none text-ink-3" />
          <input
            role="combobox"
            aria-labelledby={labelId}
            aria-expanded={showList}
            aria-controls={showList ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={showList ? optionId(activeIndex) : undefined}
            autoComplete="off"
            spellCheck={false}
            maxLength={QUERY_MAX_LENGTH}
            ref={inputRef}
            // WCAG 2.4.3 : sélection pleine, la saisie garde le focus en lecture seule au lieu d'être désactivée.
            readOnly={full}
            aria-disabled={full || undefined}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setOpen(true)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent fs-[15px] text-ink outline-none aria-disabled:opacity-55"
          />
        </span>
      </div>
      <div className="flex flex-col gap-0.5 fs-[12px] text-ink-3">
        <span>{t('pickerHint')}</span>
        {/* Constat 18 de l'audit fonctionnel : sans clavier, l'aide des touches n'a pas d'objet. */}
        <span className="pointer-coarse:hidden">{t('pickerKeys')}</span>
      </div>
      {loading ? null : failed ? (
        <LoadErrorState heading="h3" onRetry={onRetry ?? (() => undefined)} />
      ) : friends.length === 0 ? (
        <p className="fs-[13px] text-ink-3">{t('pickerNoFriends')}</p>
      ) : allExcluded ? (
        <p className="fs-[13px] text-ink-3">{t('pickerAllMembers')}</p>
      ) : showList ? (
        <FriendOptions
          id={listId}
          title={t('pickerBest')}
          label={t('pickerList')}
          ranked={ranked}
          activeIndex={activeIndex}
          optionId={optionId}
          onChoose={choose}
        />
      ) : null}
      {/* Région live toujours présente, même vide (une annonce n'est lue que si son conteneur existait déjà) ; vide,
          elle annule l'écart de la colonne. */}
      <p role="status" className="fs-[13px] text-ink-3 empty:-mt-2">
        {noMatch ? t('pickerNoMatch', { query: isolate(query) }) : ''}
      </p>
    </div>
  )
}
