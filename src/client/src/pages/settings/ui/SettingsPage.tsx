import { type ReactNode, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { initialsOf, useLoginMethods } from '@/entities/account'
import { Empreinte, useFingerprint } from '@/entities/key'
import { useOwnIdentity } from '@/entities/keyring'
import { type Account, useCurrentAccount } from '@/entities/session'
import { ProfileCard } from '@/features/change-display-name'
import { EmailCard } from '@/features/change-email'
import { DeleteAccountCard } from '@/features/delete-account'
import { PasswordCard } from '@/features/change-password'
import { EraseKeysButton, LogoutButton } from '@/features/logout'
import { BlockedUsersCard } from '@/features/block-user'
import { useLock } from '@/features/lock-screen'
import { AutoLockCard, PreferencesCards } from '@/features/update-preferences'
import { PrivacyCards } from '@/features/update-privacy'
import {
  ReauthDialog,
  type ReauthReturnError,
  ReauthReturnAlert,
  useOAuthReturnError,
} from '@/features/reauthenticate'
import {
  ROUTES,
  SETTINGS_ACCOUNT,
  SETTINGS_DANGER,
  SETTINGS_PREFERENCES,
  SETTINGS_PRIVACY,
  SETTINGS_SECTION_PARAM,
  SETTINGS_SECURITY,
  type SettingsSection,
  settingsSectionOf,
} from '@/shared/config'
import { useMessages } from '@/shared/i18n'
import { useMediaQuery, WIDE_SCREEN } from '@/shared/lib'
import { Avatar, LoadErrorState, LockIcon } from '@/shared/ui'
import { settingsMessages } from '../i18n'
import {
  AccountIcon,
  ChevronLeft,
  ChevronRight,
  DangerIcon,
  EyeOffIcon,
  ShieldIcon,
  SlidersIcon,
} from './icons'
import { KeysCard } from './KeysCard'
import { LinkedAccountsCard } from './LinkedAccountsCard'
import { SecurityJournalCard } from './SecurityJournalCard'
import { SessionsCard } from './SessionsCard'
import { TotpCard } from './TotpCard'

/**
 * Paramètres (ACC-01 à ACC-03, ADR 0035). Ordinateur et tablette : navigation des sections à gauche, section choisie à
 * droite (Compte par défaut). Téléphone : la liste des sections, puis la sous-page choisie en plein écran
 * (Parametres-Telephone-Preferences). Compte en P0 (point 4), Sécurité depuis l'ADR 0054 (décision 5).
 *
 * La section Compte garde la même place dans l'arbre d'une disposition à l'autre : tourner un téléphone (390 ↔ 844 px)
 * ne ferme ni un dialogue ni une saisie. Passer sous 640 px en regardant Compte ouvre sa sous-page, pas la liste.
 */
export function SettingsPage() {
  const account = useCurrentAccount().data
  const wide = useMediaQuery(WIDE_SCREEN)
  const { lock } = useLock()
  const [params, setParams] = useSearchParams()
  const returnError = useOAuthReturnError()
  const subpage = settingsSectionOf(params) !== null
  const section: SettingsSection = settingsSectionOf(params) ?? 'compte'
  // Largeur du rendu précédent ; passer sous 640 px en regardant Compte garde Compte le temps que l'adresse prenne
  // ?section=compte (réglage d'état pendant le rendu, comme le recommande React).
  const [lastWide, setLastWide] = useState(wide)
  const [keepAccount, setKeepAccount] = useState(false)
  if (lastWide !== wide) {
    setLastWide(wide)
    if (lastWide && !subpage) {
      setKeepAccount(true)
    }
  }
  if (keepAccount && subpage) {
    setKeepAccount(false)
  }
  useEffect(() => {
    if (keepAccount && !subpage) {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set(SETTINGS_SECTION_PARAM, 'compte')
          return next
        },
        { replace: true },
      )
    }
  }, [keepAccount, subpage, setParams])
  if (account == null) {
    return null
  }
  if (!wide && !subpage && !keepAccount) {
    return <PhoneList account={account} returnError={returnError} />
  }
  return (
    <div className="flex min-h-0 flex-1">
      {wide && <SectionsNav section={section} />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        {!wide && <BackLink />}
        <main className="min-w-0 flex-1">
          <div
            className={
              wide
                ? 'flex flex-col gap-4 px-6 pt-6 pb-10 lg:max-w-176 lg:gap-5 lg:px-12 lg:pt-9 lg:pb-16'
                : 'flex flex-col gap-3.5 px-4 pt-1 pb-6'
            }
          >
            <SectionTitle level={wide ? 2 : 1} section={section} />
            {returnError !== null && <ReauthReturnAlert error={returnError} />}
            {section === 'securite' && (
              // Parametres-Tablette : sessions, journal de sécurité (ACC-08, ADR 0058), double authentification,
              // « Mes clés » (ADR 0054, ADR 0055), puis le verrouillage automatique (ACC-05, ADR 0056).
              <div className="flex flex-col gap-4 lg:gap-5">
                <SessionsCard headingLevel={wide ? 3 : 2} />
                <SecurityJournalCard headingLevel={wide ? 3 : 2} />
                <TotpCard account={account} headingLevel={wide ? 3 : 2} />
                <KeysCard account={account} headingLevel={wide ? 3 : 2} />
                <AutoLockCard headingLevel={wide ? 3 : 2} onLockNow={lock} />
              </div>
            )}
            {section === 'compte' && (
              <AccountContent account={account} headingLevel={wide ? 3 : 2} />
            )}
            {section === 'confidentialite' && (
              // ACC-06, FRD-12, ADR 0056 (point 5) : réglages, puis les comptes bloqués.
              <div className="flex flex-col gap-4 lg:gap-5">
                <PrivacyCards headingLevel={wide ? 3 : 2} />
                <BlockedUsersCard headingLevel={wide ? 3 : 2} />
              </div>
            )}
            {section === 'preferences' && <PreferencesCards headingLevel={wide ? 3 : 2} />}
            {section === 'zone-dangereuse' && (
              <DangerContent account={account} headingLevel={wide ? 3 : 2} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

/** ACC-07, ADR 0055 : section Zone dangereuse, la carte « Supprimer le compte » et sa ré-authentification. */
function DangerContent({
  account,
  headingLevel,
}: {
  readonly account: Account
  readonly headingLevel: 2 | 3
}) {
  const methods = useLoginMethods()
  const [pendingRetry, setPendingRetry] = useState<{ readonly retry: () => void } | null>(null)
  if (methods.data === undefined) {
    return <MethodsLoadError methods={methods} headingLevel={headingLevel} />
  }
  return (
    <>
      <DeleteAccountCard
        account={account}
        passwordSet={methods.data.passwordSet}
        headingLevel={headingLevel}
        onReauthRequired={(retry) => {
          setPendingRetry({ retry })
        }}
      />
      <ReauthDialog
        open={pendingRetry !== null}
        onReauthenticated={() => {
          pendingRetry?.retry()
          setPendingRetry(null)
        }}
        onCancel={() => {
          setPendingRetry(null)
        }}
      />
    </>
  )
}

/**
 * A10 : les méthodes du compte n'ont pu être lues (sans nouvel essai automatique) ; « Réessayer » les relit. Rien
 * pendant la lecture.
 */
function MethodsLoadError({
  methods,
  headingLevel,
}: {
  readonly methods: Pick<ReturnType<typeof useLoginMethods>, 'data' | 'isError' | 'refetch'>
  readonly headingLevel: 2 | 3
}) {
  if (!methods.isError || methods.data !== undefined) {
    return null
  }
  return (
    <LoadErrorState
      heading={headingLevel === 2 ? 'h2' : 'h3'}
      onRetry={() => {
        void methods.refetch()
      }}
    />
  )
}

/**
 * Section Compte : Profil, Courriel, Mot de passe, Comptes liés (ACC-04, ADR 0055). Tant que les méthodes du compte ne
 * sont pas lues, ni Mot de passe ni Comptes liés ne s'affichent ; un compte sans mot de passe en définit un.
 */
function AccountContent({
  account,
  headingLevel,
}: {
  readonly account: Account
  readonly headingLevel: 2 | 3
}) {
  const methods = useLoginMethods()
  // AUTH-55, ADR 0035 : l'action refusée faute de mode sudo, relancée après un mot de passe accepté.
  const [pendingRetry, setPendingRetry] = useState<{ readonly retry: () => void } | null>(null)
  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ProfileCard account={account} headingLevel={headingLevel} />
      <EmailCard
        account={account}
        headingLevel={headingLevel}
        onReauthRequired={(retry) => {
          setPendingRetry({ retry })
        }}
      />
      <MethodsLoadError methods={methods} headingLevel={headingLevel} />
      {methods.data !== undefined && (
        <PasswordCard
          account={account}
          passwordSet={methods.data.passwordSet}
          headingLevel={headingLevel}
          onReauthRequired={(retry) => {
            setPendingRetry({ retry })
          }}
        />
      )}
      {methods.data !== undefined && (
        <LinkedAccountsCard
          methods={methods.data}
          headingLevel={headingLevel}
          onReauthRequired={(retry) => {
            setPendingRetry({ retry })
          }}
        />
      )}
      <ReauthDialog
        open={pendingRetry !== null}
        onReauthenticated={() => {
          pendingRetry?.retry()
          setPendingRetry(null)
        }}
        onCancel={() => {
          setPendingRetry(null)
        }}
      />
    </div>
  )
}

const SECTION_TITLE = {
  compte: 'account',
  securite: 'security',
  confidentialite: 'privacy',
  preferences: 'preferences',
  'zone-dangereuse': 'danger',
} as const

function SectionTitle({
  level,
  section,
}: {
  readonly level: 1 | 2
  readonly section: SettingsSection
}) {
  const t = useMessages(settingsMessages)
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <header className="flex min-h-10 items-center sm:min-h-11">
      <Heading className="m-0 fs-[26px] font-bold tracking-[-0.025em] sm:tracking-[-0.02em]">
        {t(SECTION_TITLE[section])}
      </Heading>
    </header>
  )
}

const NAV_LINK =
  'flex min-h-11 items-center gap-3 rounded-[10px] px-3 py-2.5 font-semibold no-underline'
const NAV_CURRENT = 'bg-accent-soft text-accent-text'
const NAV_OTHER = 'text-ink-2'

/** Ordinateur (280 px) et tablette (232 px) : navigation des sections, et « Se déconnecter » en bas. */
function SectionsNav({ section }: { readonly section: SettingsSection }) {
  const t = useMessages(settingsMessages)
  return (
    // ADR 0062 (décision 2), Parametres-Ordinateur : la colonne tient à la hauteur du cadre, « Se déconnecter » en bas ;
    // seul le contenu défile.
    <nav
      aria-label={t('sections')}
      className="flex w-58 flex-none flex-col gap-3 overflow-y-auto border-r border-line bg-surface px-3 pt-6 pb-5 lg:w-70 lg:px-4 lg:py-8"
    >
      <h1 className="m-0 flex min-h-11 items-center px-2 fs-[20px] font-bold tracking-[-0.025em] lg:min-h-0">
        {t('title')}
      </h1>
      <div className="flex flex-col gap-0.5">
        <Link
          to={ROUTES.SETTINGS}
          aria-current={section === 'compte' ? 'page' : undefined}
          className={`${NAV_LINK} ${section === 'compte' ? NAV_CURRENT : NAV_OTHER}`}
        >
          <AccountIcon size={20} />
          {t('account')}
        </Link>
        <Link
          to={SETTINGS_SECURITY}
          aria-current={section === 'securite' ? 'page' : undefined}
          className={`${NAV_LINK} ${section === 'securite' ? NAV_CURRENT : NAV_OTHER}`}
        >
          <ShieldIcon size={20} />
          {t('security')}
        </Link>
        <Link
          to={SETTINGS_PRIVACY}
          aria-current={section === 'confidentialite' ? 'page' : undefined}
          className={`${NAV_LINK} ${section === 'confidentialite' ? NAV_CURRENT : NAV_OTHER}`}
        >
          <EyeOffIcon size={20} />
          {t('privacy')}
        </Link>
        <Link
          to={SETTINGS_PREFERENCES}
          aria-current={section === 'preferences' ? 'page' : undefined}
          className={`${NAV_LINK} ${section === 'preferences' ? NAV_CURRENT : NAV_OTHER}`}
        >
          <SlidersIcon size={20} />
          {t('preferences')}
        </Link>
        {/* ACC-07 : Parametres-Ordinateur, en --danger. */}
        <Link
          to={SETTINGS_DANGER}
          aria-current={section === 'zone-dangereuse' ? 'page' : undefined}
          className={`${NAV_LINK} ${section === 'zone-dangereuse' ? 'bg-danger-soft text-danger' : 'text-danger'}`}
        >
          <DangerIcon size={20} />
          {t('danger')}
        </Link>
      </div>
      <div className="mt-auto lg:pt-4">
        <LogoutButton />
        {/* KEY-42, ADR 0054 (décision 1). */}
        <EraseKeysButton variant="nav" />
      </div>
    </nav>
  )
}

/**
 * Téléphone : carte du profil avec le motif de votre clé (KEY-52, 40 px), liste des sections, « Se déconnecter » et
 * « Se déconnecter et effacer les clés de cet appareil ».
 */
function PhoneList({
  account,
  returnError,
}: {
  readonly account: Account
  readonly returnError: ReauthReturnError | null
}) {
  const t = useMessages(settingsMessages)
  const fingerprint = useFingerprint(useOwnIdentity(account.id)?.ikPublic)
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-4 pb-6">
      <header className="flex min-h-11 items-center">
        <h1 className="m-0 fs-[26px] font-bold tracking-[-0.025em]">{t('title')}</h1>
      </header>
      {returnError !== null && <ReauthReturnAlert error={returnError} />}
      <Link
        to={SETTINGS_ACCOUNT}
        className="flex items-center gap-3.5 rounded-[18px] bg-surface py-3.5 pr-2.5 pl-3.5 text-ink no-underline inset-ring inset-ring-line"
      >
        <Avatar initials={initialsOf(account.displayName)} size={56} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.75">
          <span className="truncate fs-[17px] font-bold tracking-[-0.01em]">
            {account.displayName}
          </span>
          <span className="flex min-w-0 items-center gap-1.25 font-mono fs-[13px] text-ink-3">
            <span className="truncate">@{account.username}</span>
            <LockIcon size={13} label={t('usernameFinal')} />
          </span>
        </span>
        {fingerprint !== undefined && <Empreinte fingerprint={fingerprint} size={40} />}
        <ChevronRight />
      </Link>
      <nav aria-label={t('sections')} className="flex flex-col gap-3">
        <ul className="m-0 list-none rounded-[18px] bg-surface p-0 inset-ring inset-ring-line">
          <li className="border-b border-line">
            <PhoneSection
              to={SETTINGS_ACCOUNT}
              icon={<AccountIcon size={19} />}
              title={t('account')}
              summary={t('accountSummary')}
            />
          </li>
          <li className="border-b border-line">
            <PhoneSection
              to={SETTINGS_SECURITY}
              icon={<ShieldIcon size={19} />}
              title={t('security')}
              summary={t('securitySummary')}
            />
          </li>
          <li className="border-b border-line">
            <PhoneSection
              to={SETTINGS_PRIVACY}
              icon={<EyeOffIcon size={19} />}
              title={t('privacy')}
              summary={t('privacySummary')}
            />
          </li>
          <li>
            <PhoneSection
              to={SETTINGS_PREFERENCES}
              icon={<SlidersIcon size={19} />}
              title={t('preferences')}
              summary={t('preferencesSummary')}
            />
          </li>
        </ul>
        {/* ACC-07 : Parametres-Telephone, carte à part en --danger. */}
        <Link
          to={SETTINGS_DANGER}
          className="flex min-h-16 items-center gap-3 rounded-[18px] bg-surface py-2.5 pr-2.5 pl-3.5 text-danger no-underline inset-ring inset-ring-line"
        >
          <span
            aria-hidden="true"
            className="grid size-9 flex-none place-items-center rounded-[10px] bg-danger-soft text-danger"
          >
            <DangerIcon size={19} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="fs-[15.5px] font-semibold">{t('danger')}</span>
            <span className="fs-[13px] leading-[1.3] text-ink-3">{t('dangerSummary')}</span>
          </span>
          <ChevronRight />
        </Link>
      </nav>
      <LogoutButton />
      {/* KEY-42, ADR 0054 (décision 1). */}
      <EraseKeysButton variant="list" />
    </main>
  )
}

/** Téléphone : une ligne de la liste des sections (Parametres-Telephone). */
function PhoneSection({
  to,
  icon,
  title,
  summary,
}: {
  readonly to: string
  readonly icon: ReactNode
  readonly title: string
  readonly summary: string
}) {
  return (
    <Link
      to={to}
      className="flex min-h-16 items-center gap-3 py-2.5 pr-2.5 pl-3.5 text-ink no-underline"
    >
      <span
        aria-hidden="true"
        className="grid size-9 flex-none place-items-center rounded-[10px] bg-sunken text-ink-2 inset-ring inset-ring-line"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="fs-[15.5px] font-semibold">{title}</span>
        <span className="fs-[13px] leading-[1.3] text-ink-3">{summary}</span>
      </span>
      <ChevronRight />
    </Link>
  )
}

/** Téléphone : retour « Paramètres » de la sous-page (la coque y retire la barre du bas). */
function BackLink() {
  const t = useMessages(settingsMessages)
  return (
    <div className="flex h-13 flex-none items-center px-2 py-1">
      <Link
        to={ROUTES.SETTINGS}
        className="inline-flex min-h-11 items-center gap-1 rounded-[10px] pr-3 pl-1.5 fs-[15px] font-semibold text-accent-text no-underline"
      >
        <ChevronLeft />
        {t('back')}
      </Link>
    </div>
  )
}
