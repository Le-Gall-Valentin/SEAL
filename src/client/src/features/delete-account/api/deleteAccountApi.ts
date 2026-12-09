import { conversationsApi } from '@/entities/conversation'
import { requestNoContent } from '@/shared/api'
import { ROUTES } from '@/shared/config'
import { allPages } from '@/shared/lib'
import type { IDeleteAccountApi } from './IDeleteAccountApi'

/**
 * Adaptateur HTTP de la suppression ; ré-authentification et départ d'un groupe sont ceux des tranches reauthenticate et
 * leave-group, branchés par la racine de composition (une tranche n'en importe pas une autre, ADR 0012).
 */
export const deleteAccountApi: Omit<IDeleteAccountApi, 'reauthenticate' | 'leave'> = {
  async activeGroups(me) {
    const wanted = me.toLowerCase()
    const conversations = await allPages((after) => conversationsApi.list(after))
    return conversations
      .filter(
        (conversation) =>
          conversation.type === 'GROUP' &&
          conversation.members.some((member) => member.userId.toLowerCase() === wanted),
      )
      .map((conversation) => conversation.id)
  },
  deleteAccount(username) {
    return requestNoContent('/api/v1/account', { method: 'DELETE', body: { username } })
  },
  leaveApp() {
    window.location.assign(ROUTES.LOGIN)
  },
}
