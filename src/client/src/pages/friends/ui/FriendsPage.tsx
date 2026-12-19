import { useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { ConversationAlert } from '@/entities/conversation'
import { type Friend, useFriends, useReceivedRequests, useSentRequests } from '@/entities/friend'
import { AnswerAlerts, useAnswerFriendRequest } from '@/features/answer-friend-request'
import { BlockUserDialog } from '@/features/block-user'
import { RemoveFriendDialog } from '@/features/remove-friend'
import { AddFriendForm, AddFriendSheet } from '@/features/send-friend-request'
import { useStartDirect } from '@/features/start-direct-conversation'
import { conversationPath, friendsTabOf } from '@/shared/config'
import { useMessages } from '@/shared/i18n'
import { LARGE_SCREEN, useFocusAfterClose, useMediaQuery } from '@/shared/lib'
import { LoadErrorState } from '@/shared/ui'
import { friendsPageMessages } from '../i18n'
import { AddFriendAside, AddFriendButton } from './AddFriend'
import { FriendList } from './FriendList'
import { FriendsTabs } from './FriendsTabs'
import { InvitationsPanel } from './InvitationsPanel'

/** ADR 0062 (décision 2), Amis-Ordinateur : l'écran défile dans sa zone, dans le cadre à hauteur d'écran de la coque. */
export function FriendsPage() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <FriendsContent />
    </div>
  )
}

/**
 * Écran Amis (Amis-Ordinateur, Amis-Tablette, Amis-Telephone ; ADR 0038) : onglets Amis et Invitations ; dès
 * 1024 px, l'aside « Ajouter un ami » ; en dessous, le bouton rond et la feuille (point 4).
 */
function FriendsContent() {
  const t = useMessages(friendsPageMessages)
  const large = useMediaQuery(LARGE_SCREEN)
  const [params] = useSearchParams()
  const tab = friendsTabOf(params)
  const friends = useFriends()
  const received = useReceivedRequests()
  const sent = useSentRequests()
  const answers = useAnswerFriendRequest()
  const navigate = useNavigate()
  // CNV-01, ADR 0038 (point 3) : « Envoyer un message » ouvre la directe, trouvée ou créée (ADR 0041, point 1).
  const direct = useStartDirect((conversationId) => {
    void navigate(conversationPath(conversationId))
  })
  const [messagingId, setMessagingId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [removing, setRemoving] = useState<Friend | null>(null)
  // FRD-12 : un ami (menu) ou l'émetteur d'une invitation reçue (ADR 0056, décision 12).
  const [blocking, setBlocking] = useState<{
    readonly userId: string
    readonly username: string
  } | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const { target: title, closed } = useFocusAfterClose(removing !== null || blocking !== null)
  // L'alerte d'un refus de « Envoyer un message » ne vaut que jusqu'à l'action suivante.
  const startAction = () => {
    direct.reset()
  }
  const block = (user: { readonly userId: string; readonly username: string }) => {
    startAction()
    setBlocking(user)
  }
  const openAdd = () => {
    startAction()
    if (large) {
      field.current?.focus()
    } else {
      setSheetOpen(true)
    }
  }
  return (
    <main className="mx-auto flex w-full max-w-184 flex-col gap-4 px-4 pt-4 pb-6 sm:px-8 sm:pt-6 sm:pb-12 lg:max-w-288 lg:px-10 lg:pt-8">
      <header className="flex min-h-11 items-center justify-between gap-3">
        <h1
          ref={title}
          tabIndex={-1}
          className="m-0 fs-[26px] font-bold tracking-[-0.025em] outline-none"
        >
          {t('title')}
        </h1>
        {!large && (
          <AddFriendButton
            label={t('addFriend')}
            expanded={sheetOpen}
            onClick={() => {
              startAction()
              setSheetOpen(true)
            }}
          />
        )}
      </header>
      <FriendsTabs
        tab={tab}
        friendCount={friends.data?.length}
        receivedCount={received.data?.length ?? 0}
      />
      <AnswerAlerts gone={answers.gone} failure={answers.formFailure} />
      <ConversationAlert failure={direct.failure} />
      <div className={large ? 'flex items-start gap-8' : 'flex flex-col'}>
        <div className="min-w-0 flex-1">
          {tab === 'invitations' ? (
            (received.isError && received.data === undefined) ||
            (sent.isError && sent.data === undefined) ? (
              <LoadErrorState
                heading="h2"
                onRetry={() => {
                  void received.refetch()
                  void sent.refetch()
                }}
              />
            ) : (
              received.data !== undefined &&
              sent.data !== undefined && (
                <InvitationsPanel
                  received={received.data}
                  sent={sent.data}
                  busyId={answers.busyId}
                  onAccept={answers.accept}
                  onDecline={answers.decline}
                  onRevoke={answers.revoke}
                  onBlock={block}
                />
              )
            )
          ) : friends.isError && friends.data === undefined ? (
            <LoadErrorState heading="h2" onRetry={() => void friends.refetch()} />
          ) : (
            friends.data !== undefined && (
              <FriendList
                friends={friends.data}
                onAdd={openAdd}
                onMessage={(friend) => {
                  setMessagingId(friend.userId)
                  direct.open(friend.userId)
                }}
                messagingId={direct.pending ? messagingId : null}
                onRemove={(friend) => {
                  startAction()
                  setRemoving(friend)
                }}
                onBlock={block}
              />
            )
          )}
        </div>
        {large && (
          <AddFriendAside title={t('addFriend')}>
            <AddFriendForm
              onAccept={answers.acceptNow}
              answering={answers.busyId !== null}
              inputRef={field}
            />
          </AddFriendAside>
        )}
      </div>
      {!large && (
        <AddFriendSheet
          open={sheetOpen}
          onClose={() => {
            setSheetOpen(false)
          }}
          onAccept={answers.acceptNow}
          answering={answers.busyId !== null}
        />
      )}
      <RemoveFriendDialog
        friend={removing}
        onClose={(removed) => {
          closed(removed)
          setRemoving(null)
        }}
      />
      <BlockUserDialog
        user={blocking}
        onClose={(blocked) => {
          closed(blocked)
          setBlocking(null)
        }}
      />
    </main>
  )
}
