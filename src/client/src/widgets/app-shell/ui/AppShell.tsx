import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { initialsOf } from '@/entities/account'
import { useConversations } from '@/entities/conversation'
import { useReceivedRequests } from '@/entities/friend'
import { useCurrentAccount } from '@/entities/session'
import { LockedScreen, LockProvider, useLock } from '@/features/lock-screen'
import { ReauthDialog } from '@/features/reauthenticate'
import { OfflineQueueProvider, QueuedSenders, useOfflineQueue } from '@/features/send-message'
import { conversationIdOf, ROUTES, settingsSectionOf } from '@/shared/config'
import { useMessages } from '@/shared/i18n'
import { Avatar, PhoqueHead } from '@/shared/ui'
import { appShellMessages } from '../i18n'
import { useRealtimeUpdates } from '../model/useRealtimeUpdates'
import { ConversationsIcon, FriendsIcon, SettingsIcon } from './icons'
import { RealtimeBanner } from './RealtimeBanner'

/**
 * Coque du compte actif (ADR 0035, point 3) : navigation principale de la maquette, en rail sur ordinateur (88 px,
 * libellés) et sur tablette (72 px, icônes), en barre du bas sur téléphone. Amis porte la pastille des invitations
 * reçues (FRD-04, ADR 0038) ; Conversations, celle des non-lus (CNV-04, ADR 0048).
 */
export function AppShell() {
  return (
    <LockProvider>
      <LockableShell />
    </LockProvider>
  )
}

/**
 * ACC-05, ADR 0056 (décisions 4, 10 et 17) : verrouillé, conversations, paramètres et navigation quittent le DOM ; la
 * ré-authentification s'ouvre, et seule sa réussite rouvre l'application. La connexion temps réel reste ouverte. WCAG
 * 2.4.3 : fermer le dialogue rend le focus à « Déverrouiller » ; rouvrir l'application le porte au titre de la page.
 */
/** La ré-authentification lève le verrou : ses textes parlent de reprendre (ADR 0056, décision 17). */
const UNLOCK = 'unlock'

function LockableShell() {
  const { locked, unlock, leaveForProvider } = useLock()
  const [reauthOpen, setReauthOpen] = useState(true)
  const [reopened, setReopened] = useState(false)
  const unlockButton = useRef<HTMLButtonElement>(null)
  // TRN-10, ADR 0043 : une seule connexion temps réel, pour tous les écrans du compte actif.
  const realtime = useRealtimeUpdates(locked)
  const me = useCurrentAccount().data?.id
  useEffect(() => {
    if (locked && !reauthOpen) {
      unlockButton.current?.focus()
    }
  }, [locked, reauthOpen])
  // MSG-10, ADR 0056 (décision 8) : la file hors ligne vit avec la connexion temps réel ; ses messages partent à la
  // reconnexion, conversation ouverte ou non.
  return (
    <OfflineQueueProvider connection={realtime}>
      {me !== undefined && <QueuedSenders me={me} />}
      {locked ? (
        <LockedApp
          unlockRef={unlockButton}
          reauthOpen={reauthOpen}
          setReauthOpen={setReauthOpen}
          onUnlocked={() => {
            setReopened(true)
            unlock()
          }}
          leaveForProvider={leaveForProvider}
        />
      ) : (
        <Shell realtime={realtime} focusTitle={reopened} />
      )}
    </OfflineQueueProvider>
  )
}

function LockedApp({
  unlockRef,
  reauthOpen,
  setReauthOpen,
  onUnlocked,
  leaveForProvider,
}: {
  readonly unlockRef: RefObject<HTMLButtonElement | null>
  readonly reauthOpen: boolean
  readonly setReauthOpen: (open: boolean) => void
  readonly onUnlocked: () => void
  readonly leaveForProvider: () => void
}) {
  return (
    <>
      <LockedScreen
        unlockRef={unlockRef}
        onUnlock={() => {
          setReauthOpen(true)
        }}
      />
      <ReauthDialog
        open={reauthOpen}
        purpose={UNLOCK}
        onProviderFollow={leaveForProvider}
        onReauthenticated={() => {
          setReauthOpen(true)
          onUnlocked()
        }}
        onCancel={() => {
          setReauthOpen(false)
        }}
      />
    </>
  )
}

interface ShellProps {
  readonly realtime: ReturnType<typeof useRealtimeUpdates>
  /** Après un déverrouillage : le focus va au titre de la page, sinon au contenu. */
  readonly focusTitle: boolean
}

function Shell({ realtime, focusTitle }: ShellProps) {
  const location = useLocation()
  const { offlineNotice } = useOfflineQueue()
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focusTitle) {
      return
    }
    const target = content.current?.querySelector('h1') ?? content.current
    if (target !== null) {
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1')
      }
      target.focus()
    }
  }, [focusTitle])
  const params = new URLSearchParams(location.search)
  // Parametres-Telephone-Preferences : une sous-page des paramètres occupe tout l'écran, sans la barre du bas ;
  // Conv-Telephone-Fil de même pour un fil ouvert (ADR 0041, point 1).
  const fullScreen =
    (location.pathname === ROUTES.SETTINGS && settingsSectionOf(params) !== null) ||
    (location.pathname === ROUTES.HOME && conversationIdOf(params) !== null)
  return (
    // ADR 0062 (décisions 2 et 4), maquettes Conv-Ordinateur et Conv-Telephone-Fil : la coque tient à la hauteur de
    // l'écran, mais au moins 640 px (`min-height: 640px`) ; chaque écran fait défiler ses propres zones (liste, fil,
    // contenu), et sur un écran plus bas, le document défile.
    <div className="flex h-dvh min-h-160 flex-col overflow-hidden bg-bg font-sans text-ink sm:flex-row">
      <Rail />
      <div ref={content} className="flex min-h-0 min-w-0 flex-1 flex-col outline-none">
        <RealtimeBanner status={realtime} offline={offlineNotice} />
        <Outlet />
      </div>
      {!fullScreen && <BottomBar />}
    </div>
  )
}

const DESTINATIONS = [
  {
    to: ROUTES.HOME,
    label: 'conversations',
    icon: <ConversationsIcon />,
    end: true,
    counter: 'conversations',
  },
  { to: ROUTES.FRIENDS, label: 'friends', icon: <FriendsIcon />, end: false, counter: 'friends' },
  { to: ROUTES.SETTINGS, label: 'settings', icon: <SettingsIcon />, end: false, counter: null },
] as const

/** FRD-04, CNV-04 : nombre affiché sur une pastille, plafonné à « 99+ » ; rien à zéro. */
function badgeOf(count: number): string | null {
  return count === 0 ? null : count > 99 ? '99+' : String(count)
}

interface CountedEntry {
  readonly badge: string | null
  /** Nom accessible : le libellé et le compte (« Amis, 2 invitations »). */
  readonly name: string
}

/**
 * FRD-04 : invitations reçues en attente (modèle Amis-Tablette, ADR 0038) ; CNV-04 : non-lus de toutes les
 * conversations, nommées comme dans Conv-Tablette (« Conversations, 5 non lus », ADR 0048 décision 17).
 */
function useCountedEntries(): Record<'friends' | 'conversations', CountedEntry> {
  const t = useMessages(appShellMessages)
  const invitations = useReceivedRequests().data?.length ?? 0
  const unread = (useConversations().data ?? []).reduce(
    (total, conversation) => total + conversation.unreadCount,
    0,
  )
  return {
    friends: {
      badge: badgeOf(invitations),
      name:
        invitations === 0
          ? t('friends')
          : invitations === 1
            ? t('friendsOne')
            : t('friendsMany', { count: String(invitations) }),
    },
    conversations: {
      badge: badgeOf(unread),
      name:
        unread === 0
          ? t('conversations')
          : unread === 1
            ? t('conversationsOne')
            : t('conversationsMany', { count: String(unread) }),
    },
  }
}

const BADGE =
  'absolute grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 fs-[11px] font-bold text-on-accent'

/** Ordinateur et tablette : rail vertical à gauche. */
function Rail() {
  const t = useMessages(appShellMessages)
  const counted = useCountedEntries()
  return (
    <nav
      aria-label={t('mainNav')}
      className="hidden w-18 flex-none flex-col items-center gap-2 border-r border-line bg-sunken pt-3.5 pb-4 sm:flex lg:w-22"
    >
      <Link
        to={ROUTES.HOME}
        aria-label={t('home')}
        className="mb-3 grid size-12 place-items-center rounded-[14px]"
      >
        <span className="lg:hidden">
          <PhoqueHead size={32} />
        </span>
        <span className="hidden lg:block">
          <PhoqueHead size={34} />
        </span>
      </Link>
      <div className="flex flex-1 flex-col gap-2 lg:gap-1.5">
        {DESTINATIONS.map(({ counter, ...destination }) => (
          <RailLink
            key={destination.to}
            {...destination}
            text={t(destination.label)}
            name={counter === null ? t(destination.label) : counted[counter].name}
            badge={counter === null ? null : counted[counter].badge}
          />
        ))}
      </div>
      <ProfileLink />
    </nav>
  )
}

interface DestinationProps {
  readonly to: string
  /** Libellé visible (ordinateur, barre du bas). */
  readonly text: string
  /** Nom accessible : le libellé, et le compte de la pastille. */
  readonly name: string
  readonly icon: ReactNode
  readonly end: boolean
  readonly badge: string | null
}

function RailLink({ to, text, name, icon, end, badge }: DestinationProps) {
  return (
    <NavLink
      to={to}
      end={end}
      aria-label={name}
      className={({ isActive }) =>
        `relative grid size-13 place-items-center rounded-[14px] no-underline lg:flex lg:h-auto lg:min-h-15 lg:w-full lg:flex-col lg:items-center lg:justify-center lg:gap-1 lg:fs-[10.5px] lg:font-semibold ${
          isActive ? 'bg-accent-soft-2 text-accent-text lg:bg-accent-soft' : 'text-ink-3'
        }`
      }
    >
      {icon}
      <span aria-hidden="true" className="hidden lg:inline">
        {text}
      </span>
      {badge !== null && (
        <span aria-hidden="true" className={`${BADGE} top-0.5 right-0 lg:top-1 lg:right-3.5`}>
          {badge}
        </span>
      )}
    </NavLink>
  )
}

/** « Mon profil » : les initiales du nom affiché, vers Paramètres. */
function ProfileLink() {
  const t = useMessages(appShellMessages)
  const account = useCurrentAccount().data
  return (
    <Link
      to={ROUTES.SETTINGS}
      aria-label={t('profile')}
      className="grid size-10 place-items-center rounded-full no-underline"
    >
      <Avatar initials={account == null ? '' : initialsOf(account.displayName)} size={40} />
    </Link>
  )
}

/** Téléphone : barre du bas, une colonne par destination. */
function BottomBar() {
  const t = useMessages(appShellMessages)
  const counted = useCountedEntries()
  return (
    <nav
      aria-label={t('mainNav')}
      className="grid h-16 flex-none grid-cols-3 border-t border-line bg-surface sm:hidden"
    >
      {DESTINATIONS.map(({ to, label, icon, end, counter }) => {
        const entry = counter === null ? null : counted[counter]
        return (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={entry !== null && entry.badge !== null ? entry.name : undefined}
            className={({ isActive }) =>
              `group flex flex-col items-center justify-center gap-0.75 fs-[11px] font-semibold no-underline ${
                isActive ? 'text-accent-text' : 'text-ink-3'
              }`
            }
          >
            <span className="relative grid h-7.5 w-14 place-items-center rounded-full group-aria-[current=page]:bg-accent-soft">
              {icon}
              {entry !== null && entry.badge !== null && (
                <span aria-hidden="true" className={`${BADGE} -top-1 right-1.5`}>
                  {entry.badge}
                </span>
              )}
            </span>
            {t(label)}
          </NavLink>
        )
      })}
    </nav>
  )
}
