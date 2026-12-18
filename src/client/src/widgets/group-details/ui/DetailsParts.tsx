import type { RefObject } from 'react'
import type { Member } from '@/entities/conversation'
import { CrossIcon, LoadErrorState } from '@/shared/ui'
import { LeaveIcon, PersonPlusIcon, ShieldIcon } from './icons'
import { MemberRow, type MemberIdentity } from './MemberRow'
import { LinkButton } from './parts'

/** Conv-Ordinateur, Conv-Tablette : le titre du panneau des infos et son bouton de fermeture. */
export function PanelHeader({
  titleId,
  title,
  closeLabel,
  onClose,
}: {
  readonly titleId: string
  readonly title: string
  readonly closeLabel: string
  readonly onClose: () => void
}) {
  return (
    <div className="flex min-h-16 items-center gap-2 border-b border-line py-2 pr-2 pl-5">
      <h2 id={titleId} className="m-0 flex-1 text-[16px] font-bold">
        {title}
      </h2>
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="grid size-11 place-items-center rounded-[10px] text-ink-2"
      >
        <CrossIcon />
      </button>
    </div>
  )
}

/**
 * GRP-03, GRP-04 : les membres du groupe. A10 : tant que la liste d'amis n'est pas lue (`friendIds` nul), aucun membre
 * n'est montré, pour qu'aucun n'ait l'air d'un ami ; son échec se réessaie.
 */
export function MemberList({
  me,
  members,
  friendIds,
  identityOf,
  removable,
  onRemove,
  failed,
  onRetry,
}: {
  readonly me: string
  readonly members: readonly Member[]
  readonly friendIds: ReadonlySet<string> | null
  readonly identityOf: (userId: string) => MemberIdentity
  readonly removable: (userId: string) => boolean
  readonly onRemove: (member: Member) => void
  readonly failed: boolean
  readonly onRetry: () => void
}) {
  if (friendIds === null) {
    return failed ? <LoadErrorState heading="h3" onRetry={onRetry} /> : null
  }
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {members.map((member) => (
        <MemberRow
          key={member.userId}
          member={member}
          isMe={member.userId === me}
          friend={friendIds.has(member.userId)}
          identity={identityOf(member.userId)}
          onRemove={
            removable(member.userId)
              ? () => {
                  onRemove(member)
                }
              : undefined
          }
        />
      ))}
    </ul>
  )
}

/** CNV-07, ADR 0056 (décision 9) : « Quitter le groupe » ; un groupe quitté se relit seulement. */
export function LeaveButton({
  label,
  onClick,
}: {
  readonly label: string
  readonly onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-2 self-center text-[14px] font-semibold text-danger"
    >
      <LeaveIcon />
      {label}
    </button>
  )
}

/**
 * GRP-03, WCAG 2.4.3 : le titre de la section des membres, qui reçoit le focus quand le déclencheur d'un dialogue a
 * disparu, et « Ajouter des membres » sur un groupe vérifié (ADR 0052, décision 5), avec son icône sur ordinateur.
 */
export function MembersHeading({
  id,
  headingRef,
  title,
  add,
}: {
  readonly id: string
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly title: string
  readonly add:
    { readonly label: string; readonly withIcon: boolean; readonly onClick: () => void } | undefined
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3
        id={id}
        ref={headingRef}
        tabIndex={-1}
        className="m-0 text-[12px] font-bold tracking-[0.08em] text-ink-3 uppercase outline-none"
      >
        {title}
      </h3>
      {add !== undefined && (
        <LinkButton onClick={add.onClick}>
          {add.withIcon && <PersonPlusIcon />}
          {add.label}
        </LinkButton>
      )}
    </div>
  )
}

/** Conv-Ordinateur : la mention du chiffrement de bout en bout, dans l'aside seulement. */
export function EncryptionNotice({ text }: { readonly text: string }) {
  return (
    <p className="m-0 flex gap-2.5 rounded-[14px] border border-line bg-accent-soft px-3 py-2.5 text-[13px] leading-[1.4] text-accent-text">
      <ShieldIcon />
      {text}
    </p>
  )
}
