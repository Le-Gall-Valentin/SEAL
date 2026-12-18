import { initialsOf } from '@/entities/account'
import { type Member } from '@/entities/conversation'
import { tintOf, usernameInitials } from '@/entities/friend'
import { Avatar } from '@/shared/ui'

/**
 * CNV-05, maquette Conv-Ordinateur : l'avatar de l'auteur d'un groupe de messages. Un membre, par son nom affiché ; un
 * ancien membre, par les deux initiales de son identifiant vérifié, comme un ami (ADR 0061, décision 3) ; sinon, la
 * place vide qui garde l'alignement.
 */
export function AuthorAvatar({
  senderId,
  author,
  formerUsername,
}: {
  readonly senderId: string | null
  readonly author: Member | undefined
  readonly formerUsername: string | undefined
}) {
  if (author !== undefined) {
    return (
      <Avatar initials={initialsOf(author.displayName)} tint={tintOf(author.userId)} size={28} />
    )
  }
  if (formerUsername !== undefined && senderId !== null) {
    return <Avatar initials={usernameInitials(formerUsername)} tint={tintOf(senderId)} size={28} />
  }
  return <span className="size-7 flex-none" />
}
