import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router'
import { useAuthorityCheck, useTransparencyCheck } from '@/entities/authority'
import { type KeyOwner, useKeyStatus } from '@/entities/keyring'
import {
  destinationFor,
  type SessionState,
  sessionStateOf,
  useCurrentAccount,
} from '@/entities/session'
import { KeySetupDialog } from '@/features/key-setup'
import { AuthorityChangedPage } from '@/pages/authority-changed'
import { CertificateUnloggedPage } from '@/pages/certificate-unlogged'
import { IdentityChangedPage } from '@/pages/identity-changed'
import { RestoreKeysPage } from '@/pages/restore-keys'
import { LogoutButton } from '@/features/logout'
import { ErrorPage } from '../layouts'
import { KeysWaitingPage } from '@/widgets/keys-waiting'
import { isMfaRequired } from '@/shared/lib'

/**
 * AUTH-16 : chaque écran n'accepte qu'un état du compte ; un autre état mène à son propre écran (destinationFor).
 * Rien ne s'affiche avant la réponse de /me ; si sa première lecture échoue, « Réessayer » le relit (A10).
 */
function useSessionGate(allow: SessionState, allowed: ReactNode = <Outlet />): ReactNode {
  const account = useCurrentAccount()
  if (account.isPending) {
    return null
  }
  // AUTH-24, ADR 0055 : /me refusé faute du code TOTP, même à la relecture, mène à la double authentification.
  const mfaPending = isMfaRequired(account.error)
  // A10 : seule une première lecture ratée remplace l'écran ; une relecture ratée (retour du focus) garde le compte
  // connu, l'écran et sa saisie.
  if (!mfaPending && account.isError && account.data === undefined) {
    return (
      <ErrorPage
        onRetry={() => {
          void account.refetch()
        }}
      />
    )
  }
  const state = sessionStateOf(account.data ?? null, mfaPending)
  return state === allow ? allowed : <Navigate to={destinationFor(state)} replace />
}

/**
 * KEY-11, ADR 0027 (point 5) : la zone du compte actif n'affiche rien avant le contrôle de l'Autorité ; une clé changée
 * ou une réponse incohérente bloque l'application. GET /pki/ca exige une session complète : seul un compte actif
 * l'interroge. Comme pour /me, seule une première lecture ratée remplace l'écran (A10).
 */
function AuthorityGate() {
  const check = useAuthorityCheck()
  if (check.data === 'changed' || check.data === 'invalid') {
    return <AuthorityChangedPage />
  }
  if (check.data === undefined) {
    return check.isError ? (
      <ErrorPage
        onRetry={() => {
          void check.refetch()
        }}
      />
    ) : null
  }
  return <KeyGate />
}

/**
 * KEY-02, KEY-33, ADR 0029 (point 3) : après l'Autorité, la zone du compte attend un trousseau complet. Première
 * connexion : le dialogue de la clé, seul sur le fond ; nouvel appareil : la restauration ; certificat d'une autre IK :
 * blocage ; verrou tenu par un autre onglet : attente (point 13). Rien du compte ne s'affiche avant « ready ». Un état
 * illisible mène à « Impossible de charger », avec « Se déconnecter » (point 10) ; une relecture ratée en
 * arrière-plan garde l'écran affiché et sa saisie (A10).
 */
function KeyGate() {
  const account = useCurrentAccount().data
  if (account === undefined || account === null) {
    return null
  }
  return <KeyGateFor owner={{ userId: account.id, username: account.username }} />
}

function KeyGateFor({ owner }: { readonly owner: KeyOwner }) {
  const keys = useKeyStatus(owner)
  if (keys.failed) {
    return <ErrorPage onRetry={keys.reread} extra={<LogoutButton variant="outlined" />} />
  }
  switch (keys.status) {
    case undefined:
      return keys.waiting ? <KeysWaitingPage /> : null
    case 'ready':
      return <TransparencyGate ownerId={owner.userId} />
    case 'setup':
      return <KeySetupDialog owner={owner} onDone={keys.reread} waiting={<KeysWaitingPage />} />
    case 'restore':
      return <RestoreKeysPage owner={owner} onRestored={keys.reread} />
    case 'stale':
      // KEY-35, ADR 0054 (décision 11) : la clé de récupération a changé ailleurs ; la nouvelle rouvre le coffre.
      return <RestoreKeysPage owner={owner} onRestored={keys.reread} stale />
    case 'foreign':
      return <IdentityChangedPage owner={owner} />
  }
}

/**
 * KEY-15, ADR 0059 (décision 7) : avec un trousseau complet, donc après la publication du certificat et à chaque
 * entrée dans la zone du compte, le certificat de l'appareil doit figurer au journal de transparence. Seul un verdict
 * « unlogged » bloque : une panne ou une réponse lente laissent l'écran, et le contrôle reprend à la relecture (A10).
 */
function TransparencyGate({ ownerId }: { readonly ownerId: string }) {
  const check = useTransparencyCheck(ownerId)
  return check.data === 'unlogged' ? <CertificateUnloggedPage /> : <Outlet />
}

/** Écrans réservés aux anonymes : connexion, inscription, Identifiant-OAuth, mot de passe oublié. */
export function AnonymousRoute() {
  return useSessionGate('anonymous')
}

/** AUTH-24, ADR 0055 : Verification-2FA, pour la seule session qui attend le code TOTP. */
export function MfaRoute() {
  return useSessionGate('mfa')
}

/** Écran du compte en attente de vérification (session restreinte). */
export function PendingRoute() {
  return useSessionGate('pending')
}

/** Écrans du compte actif, après le contrôle de l'Autorité (KEY-11) et un trousseau complet (KEY-02, KEY-33). */
export function ActiveRoute() {
  return useSessionGate('active', <AuthorityGate />)
}
