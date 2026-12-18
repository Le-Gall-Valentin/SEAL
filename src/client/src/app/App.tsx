import { QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { loginMethodsApi, usernameAvailabilityApi } from '@/entities/account'
import { authorityApi } from '@/entities/authority'
import { conversationsApi, readPointerApi } from '@/entities/conversation'
import { friendsApi } from '@/entities/friend'
import { keysApi } from '@/entities/keyring'
import { oauthProvidersApi } from '@/entities/oauth-provider'
import { passwordBlocklist } from '@/entities/password'
import { preferencesApi, privacyApi } from '@/entities/preferences'
import { messagesApi } from '@/entities/message'
import { createSendMessageApi } from '@/features/send-message'
import { createSendReceiptsApi } from '@/features/send-receipts'
import { realtimeApi, sessionApi } from '@/entities/session'
import { answerFriendRequestApi } from '@/features/answer-friend-request'
import { profileApi } from '@/features/change-display-name'
import { createGroupApi } from '@/features/create-group'
import { emailChangeApi } from '@/features/change-email'
import { passwordChangeApi } from '@/features/change-password'
import { deleteAccountApi } from '@/features/delete-account'
import { linkIdentityApi } from '@/features/link-identity'
import { loginApi } from '@/features/login'
import { logoutApi } from '@/features/logout'
import { oauthRegistrationApi } from '@/features/oauth-registration'
import { passwordResetApi } from '@/features/password-reset'
import { reauthApi } from '@/features/reauthenticate'
import { registerApi } from '@/features/register'
import { blocksApi } from '@/features/block-user'
import { removeFriendApi } from '@/features/remove-friend'
import { sendFriendRequestApi } from '@/features/send-friend-request'
import { totpLoginApi } from '@/features/totp-login'
import { totpSetupApi } from '@/features/totp-setup'
import { accountSessionsApi } from '@/entities/account-session'
import { securityEventsApi } from '@/entities/security-event'
import { browserCamera } from '@/features/scan-fingerprint'
import { verifyEmailApi } from '@/features/verify-email'
import { startDirectApi } from '@/features/start-direct-conversation'
import { leaveGroupApi } from '@/features/leave-group'
import { removeMemberApi } from '@/features/remove-group-member'
import { renameGroupApi } from '@/features/rename-group'
import { addMembersApi } from '@/features/add-group-members'
import { LanguageProvider } from '@/shared/i18n'
import {
  ApiProviders,
  type Apis,
  bootstrap,
  createCryptoStartup,
  createQueryClient,
  CryptoGate,
  ErrorBoundary,
  PreferencesProvider,
  routerErrorHandler,
} from './providers'
import { routes } from './router'

const router = createBrowserRouter(routes)
const queryClient = createQueryClient()

/** Racine de composition (ADR 0024, point 7) : seul endroit qui associe chaque port à son adaptateur. */
const apis: Apis = {
  session: sessionApi,
  authority: authorityApi,
  keys: keysApi,
  passwordBlocklist,
  usernameAvailability: usernameAvailabilityApi,
  oauthProviders: oauthProvidersApi,
  login: loginApi,
  register: registerApi,
  oauthRegistration: oauthRegistrationApi,
  verifyEmail: verifyEmailApi,
  totpLogin: totpLoginApi,
  totpSetup: totpSetupApi,
  accountSessions: accountSessionsApi,
  securityEvents: securityEventsApi,
  camera: browserCamera,
  passwordReset: passwordResetApi,
  logout: logoutApi,
  loginMethods: loginMethodsApi,
  reauth: reauthApi,
  profile: profileApi,
  passwordChange: passwordChangeApi,
  linkIdentity: linkIdentityApi,
  // ACC-07 : ré-authentification et départ d'un groupe des tranches reauthenticate et leave-group.
  deleteAccount: {
    ...deleteAccountApi,
    reauthenticate: (password) => reauthApi.reauthenticate(password),
    leave: (conversationId, op) => leaveGroupApi.leave(conversationId, op),
  },
  emailChange: emailChangeApi,
  friends: friendsApi,
  sendFriendRequest: sendFriendRequestApi,
  answerFriendRequest: answerFriendRequestApi,
  removeFriend: removeFriendApi,
  conversations: conversationsApi,
  readPointer: readPointerApi,
  startDirect: startDirectApi,
  createGroup: createGroupApi,
  addMembers: addMembersApi,
  renameGroup: renameGroupApi,
  removeMember: removeMemberApi,
  leaveGroup: leaveGroupApi,
  realtime: realtimeApi,
  messages: messagesApi,
  sendMessage: createSendMessageApi(realtimeApi),
  sendReceipts: createSendReceiptsApi(realtimeApi),
  preferences: preferencesApi,
  privacy: privacyApi,
  blocks: blocksApi,
}
// KEY-01, KEY-40 : Ed25519 et X25519 éprouvés, puis le jeton CSRF rechargé et le trousseau de l'appareil ouvert ; un
// navigateur refusé n'envoie aucune requête (ADR 0027, point 8).
const startCrypto = createCryptoStartup({
  onSupported: () => {
    bootstrap(apis)
  },
})

export function App() {
  return (
    // ACC-05 : le français avant la lecture du compte ; PreferencesProvider applique ensuite ses préférences.
    <LanguageProvider language="fr">
      <ErrorBoundary>
        <CryptoGate start={startCrypto}>
          <QueryClientProvider client={queryClient}>
            <ApiProviders apis={apis}>
              <PreferencesProvider>
                <RouterProvider
                  router={router}
                  onError={routerErrorHandler(import.meta.env.PROD)}
                />
              </PreferencesProvider>
            </ApiProviders>
          </QueryClientProvider>
        </CryptoGate>
      </ErrorBoundary>
    </LanguageProvider>
  )
}
