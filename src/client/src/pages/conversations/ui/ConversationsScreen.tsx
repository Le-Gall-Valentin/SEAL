import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import {
  conversationFailureOf,
  hasNoCounterpart,
  useConversation,
  useConversations,
} from '@/entities/conversation'
import {
  conversationIdOf,
  conversationPath,
  OPENED_FROM_LIST,
  openedFromList,
  ROUTES,
} from '@/shared/config'
import { useMessages } from '@/shared/i18n'
import { LARGE_SCREEN, useFocusAfterClose, useMediaQuery, WIDE_SCREEN } from '@/shared/lib'
import { ConversationList } from '@/widgets/conversation-list'
import { ConversationPanel, ConversationPanelSkeleton } from '@/widgets/conversation-panel'
import { ConversationSecurity } from '@/widgets/conversation-security'
import { GroupDetails } from '@/widgets/group-details'
import { NewConversationDialog } from '@/widgets/new-conversation'
import { conversationsPageMessages } from '../i18n'
import { useGoneNotice } from '../model/useGoneNotice'
import { useInfoPanel } from '../model/useInfoPanel'
import { useSecurityPanel } from '../model/useSecurityPanel'
import { ListColumn, PanelFailure } from './ConversationsLayout'

/**
 * CNV-04 : écran Conversations (Conv-Ordinateur, Conv-Tablette, Conv-Telephone-Liste, Conv-Telephone-Fil). La
 * conversation ouverte est dans l'adresse, `/?conversation={id}` (ADR 0041, point 1). Ordinateur et tablette montrent
 * la liste et le fil côte à côte ; le téléphone, l'un ou l'autre. Une conversation disparue (CNV-06), ou une directe
 * sans interlocuteur, ramène à la liste avec son alerte (ADR 0041, point 4) ; celle d'un compte supprimé reste
 * ouverte, en lecture seule (ADR 0061, décision 8).
 */
export function ConversationsScreen({ me }: { readonly me: string }) {
  const t = useMessages(conversationsPageMessages)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const large = useMediaQuery(LARGE_SCREEN)
  const wide = useMediaQuery(WIDE_SCREEN)
  const variant = large ? 'large' : wide ? 'medium' : 'small'
  const requested = conversationIdOf(params)
  const [creating, setCreating] = useState(false)
  // GRP-03 : le groupe que l'utilisateur vient de quitter n'est pas « disparu » : son 404 est attendu, et l'adresse
  // revient à la liste par une transition que la relecture peut devancer.
  const [leftId, setLeftId] = useState<string | null>(null)
  // Une fois l'adresse revenue à la liste, le groupe quitté redevient ouvrable (s'il y est réinvité).
  if (requested === null && leftId !== null) {
    setLeftId(null)
  }
  const selectedId = requested !== null && requested === leftId ? null : requested
  const detail = useConversation(selectedId)

  const failure = detail.error === null ? null : conversationFailureOf(detail.error)
  const opened = detail.data
  const gone =
    selectedId !== null &&
    // CNV-06 : une directe sans interlocuteur est disparue ; celle d'un compte supprimé reste lisible (ADR 0061, décision 8).
    (failure?.kind === 'gone' || (opened !== undefined && hasNoCounterpart(opened, me)))
  const conversation = selectedId === null || gone ? null : (opened ?? null)
  const loading = selectedId !== null && !gone && conversation === null && failure === null
  // KEY-52, ADR 0054 (décision 6) : sur ordinateur, le panneau de sécurité prend la place des infos du groupe.
  const security = useSecurityPanel(conversation?.id)
  const securityOpen = security.open
  const info = useInfoPanel(variant === 'large', conversation?.id, security)
  const compared = conversation?.members.find(
    (shown) => shown.userId === security.userId && !shown.deleted,
  )
  const you = conversation?.members.find((shown) => shown.userId === me)
  const showList = variant !== 'small' || selectedId === null || gone
  const showPanel = variant !== 'small' || (selectedId !== null && !gone)
  // Etats : « Vos conversations sont scellées » invite à choisir ; sans conversation, la liste invite déjà à en créer.
  const hasConversations = (useConversations().data?.length ?? 0) > 0

  const notice = useGoneNotice({ gone, selectedId, requested })
  // WCAG 2.4.3, GRP-03 : après un départ, le focus va au titre de la liste, une fois la conversation fermée.
  const { target: listTitle, closed: focusListTitle } = useFocusAfterClose(selectedId !== null)

  const openNew = () => {
    setCreating(true)
  }
  const location = useLocation()
  // ADR 0061 (décision 10) : sur téléphone, revenir dans l'historique quand le fil vient de la liste seule ; sinon
  // remplacer l'entrée, pour que le retour du système ne rouvre pas la conversation quittée.
  const toList = () => {
    if (variant === 'small' && openedFromList(location.state)) {
      void navigate(-1)
    } else {
      void navigate(ROUTES.HOME, { replace: true })
    }
  }

  return (
    <main className="flex min-h-0 flex-1">
      {showList && (
        <ListColumn variant={variant} notice={notice}>
          <ConversationList
            me={me}
            selectedId={conversation?.id ?? null}
            onNew={openNew}
            variant={variant}
            titleRef={listTitle}
          />
        </ListColumn>
      )}
      {showPanel && (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {failure !== null && !gone ? (
            <PanelFailure
              backLabel={variant === 'small' ? t('back') : undefined}
              onRetry={() => {
                void detail.refetch()
              }}
              onBack={toList}
            />
          ) : loading ? (
            <ConversationPanelSkeleton />
          ) : (
            (conversation !== null || hasConversations) && (
              <ConversationPanel
                me={me}
                conversation={conversation}
                variant={variant}
                infoOpen={info.open}
                infoRef={info.buttonRef}
                securityOpen={securityOpen}
                securityRef={security.buttonRef}
                onCompare={(userId) => {
                  if (security.compare(userId)) {
                    info.closeDrawer()
                  }
                }}
                onToggleInfo={info.toggle}
                onBack={toList}
                onNew={openNew}
              />
            )
          )}
        </div>
      )}
      {conversation !== null && compared !== undefined && you !== undefined && (
        <ConversationSecurity
          you={you}
          contact={compared}
          direct={conversation.type === 'DIRECT'}
          variant={variant === 'large' ? 'aside' : 'drawer'}
          open={securityOpen}
          onClose={security.close}
        />
      )}
      {conversation?.type === 'GROUP' && (variant !== 'large' || info.asideShown) && (
        <GroupDetails
          me={me}
          conversation={conversation}
          variant={variant === 'large' ? 'aside' : 'drawer'}
          open={info.open}
          onClose={info.close}
          onLeft={() => {
            info.close()
            setLeftId(conversation.id)
            focusListTitle(true)
            // GRP-03 : quitter ramène toujours à la liste, jamais à la conversation ouverte avant.
            void navigate(ROUTES.HOME, { replace: true })
          }}
        />
      )}
      <NewConversationDialog
        me={me}
        open={creating}
        onClose={() => {
          setCreating(false)
        }}
        onOpened={(conversationId) => {
          setCreating(false)
          // ADR 0061 (décision 10) : ouverte depuis la liste seule, « Retour » y revient par l'historique.
          void navigate(
            conversationPath(conversationId),
            selectedId === null ? { state: OPENED_FROM_LIST } : undefined,
          )
        }}
      />
    </main>
  )
}
