import { Navigate, type RouteObject } from 'react-router'
import { ConversationsPage } from '@/pages/conversations'
import { ChooseUsernamePage } from '@/pages/choose-username'
import { ForgotPasswordPage } from '@/pages/forgot-password'
import { FriendsPage } from '@/pages/friends'
import { LoginPage } from '@/pages/login'
import { RegisterPage } from '@/pages/register'
import { ResetPasswordPage } from '@/pages/reset-password'
import { SettingsPage } from '@/pages/settings'
import { TwoFactorPage } from '@/pages/two-factor'
import { VerifyEmailPage } from '@/pages/verify-email'
import { ROUTES } from '@/shared/config'
import { AppShell } from '@/widgets/app-shell'
import { RouteErrorBoundary } from './RouteErrorBoundary'
import { ActiveRoute, AnonymousRoute, MfaRoute, PendingRoute } from './routeGuards'

/** Route racine sans chemin : toute erreur de rendu d'une route enfant aboutit à l'état « Erreur de chargement » (A10). */
export function withRootErrorBoundary(children: RouteObject[]): RouteObject[] {
  return [{ ErrorBoundary: RouteErrorBoundary, children }]
}

export const routes = withRootErrorBoundary([
  // ADR 0041, ADR 0035 (point 3), ADR 0038 (point 5) : Conversations, Amis et Paramètres, dans la navigation
  // principale.
  {
    element: <ActiveRoute />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: ROUTES.HOME, element: <ConversationsPage /> },
          { path: ROUTES.FRIENDS, element: <FriendsPage /> },
          { path: ROUTES.SETTINGS, element: <SettingsPage /> },
        ],
      },
    ],
  },
  // AUTH-16 : écrans réservés aux anonymes ; un compte connecté va à l'écran de son état.
  {
    element: <AnonymousRoute />,
    children: [
      { path: ROUTES.LOGIN, element: <LoginPage /> },
      { path: ROUTES.REGISTER, element: <RegisterPage /> },
      { path: ROUTES.FORGOT_PASSWORD, element: <ForgotPasswordPage /> },
      // AUTH-32 : Identifiant-OAuth, dans la session anonyme de l'inscription en attente (ADR 0032).
      { path: ROUTES.CHOOSE_USERNAME, element: <ChooseUsernamePage /> },
    ],
  },
  // ADR 0024, point 9 : sans garde, pour qu'un navigateur connecté se déconnecte sans perdre le lien.
  { path: ROUTES.RESET_PASSWORD, element: <ResetPasswordPage /> },
  // AUTH-16 : la session restreinte d'un compte en attente ne voit que la vérification.
  {
    element: <PendingRoute />,
    children: [{ path: ROUTES.VERIFY_EMAIL, element: <VerifyEmailPage /> }],
  },
  // AUTH-24, ADR 0055 : Verification-2FA, pour la seule session qui attend le code TOTP.
  {
    element: <MfaRoute />,
    children: [{ path: ROUTES.TWO_FACTOR, element: <TwoFactorPage /> }],
  },
  // Aucun écran « page introuvable » dans la maquette : une adresse inconnue ramène à l'accueil (ADR 0012).
  { path: '*', element: <Navigate to="/" replace /> },
])
