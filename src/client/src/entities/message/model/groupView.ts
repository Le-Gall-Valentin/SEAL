import type { Member } from '@/entities/conversation/@x/message'
import type { GroupState } from './groupChain'

/**
 * GRP-13, ADR 0051 (décision 9) : vrai si la vue du serveur (membres actifs, administrateur, nom) est celle que le
 * journal signé déduit. Un membre fantôme inséré en base, un départ effacé ou un administrateur changé sans opération
 * signée rompent l'accord : le groupe est alors « intégrité compromise ».
 */
export function matchesServerView(
  state: GroupState,
  view: { readonly name: string | null; readonly members: readonly Member[] },
): boolean {
  const served = new Set(view.members.map((member) => member.userId.toLowerCase()))
  const admins = view.members
    .filter((member) => member.role === 'ADMIN')
    .map((member) => member.userId.toLowerCase())
  return (
    served.size === view.members.length &&
    served.size === state.arrivals.size &&
    [...state.arrivals.keys()].every((member) => served.has(member)) &&
    (state.admin === null
      ? admins.length === 0
      : admins.length === 1 && admins[0] === state.admin) &&
    view.name === state.name
  )
}
