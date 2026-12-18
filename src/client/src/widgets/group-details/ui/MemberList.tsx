import type { Member } from '@/entities/conversation'
import { LoadErrorState } from '@/shared/ui'
import { MemberRow, type MemberIdentity } from './MemberRow'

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
