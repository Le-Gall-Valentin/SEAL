import type { ReactNode } from 'react'
import {
  type ILoginMethodsApi,
  type IUsernameAvailabilityApi,
  LoginMethodsApiProvider,
  UsernameAvailabilityApiProvider,
} from '@/entities/account'
import { AuthorityApiProvider, type IAuthorityApi } from '@/entities/authority'
import {
  ConversationsApiProvider,
  type IConversationsApi,
  type IReadPointerApi,
  ReadPointerApiProvider,
} from '@/entities/conversation'
import { FriendsApiProvider, type IFriendsApi } from '@/entities/friend'
import { type IKeysApi, KeysApiProvider } from '@/entities/keyring'
import { GroupOpSigning, type IMessagesApi, MessagesApiProvider } from '@/entities/message'
import { type IOAuthProvidersApi, OAuthProvidersApiProvider } from '@/entities/oauth-provider'
import { type IPasswordBlocklist, PasswordBlocklistProvider } from '@/entities/password'
import {
  type IPreferencesApi,
  type IPrivacyApi,
  PreferencesApiProvider,
  PrivacyApiProvider,
} from '@/entities/preferences'
import {
  type IRealtimeApi,
  type ISessionApi,
  RealtimeApiProvider,
  SessionApiProvider,
} from '@/entities/session'
import {
  AnswerFriendRequestApiProvider,
  type IAnswerFriendRequestApi,
} from '@/features/answer-friend-request'
import { type IProfileApi, ProfileApiProvider } from '@/features/change-display-name'
import { AddMembersApiProvider, type IAddMembersApi } from '@/features/add-group-members'
import { CreateGroupApiProvider, type ICreateGroupApi } from '@/features/create-group'
import { type ILeaveGroupApi, LeaveGroupApiProvider } from '@/features/leave-group'
import { EmailChangeApiProvider, type IEmailChangeApi } from '@/features/change-email'
import { type IPasswordChangeApi, PasswordChangeApiProvider } from '@/features/change-password'
import { DeleteAccountApiProvider, type IDeleteAccountApi } from '@/features/delete-account'
import { type ILinkIdentityApi, LinkIdentityApiProvider } from '@/features/link-identity'
import { type ILoginApi, LoginApiProvider } from '@/features/login'
import { type ILogoutApi, LogoutApiProvider } from '@/features/logout'
import {
  type IOAuthRegistrationApi,
  OAuthRegistrationApiProvider,
} from '@/features/oauth-registration'
import { type IPasswordResetApi, PasswordResetApiProvider } from '@/features/password-reset'
import { type IReauthApi, ReauthApiProvider } from '@/features/reauthenticate'
import { type IRegisterApi, RegisterApiProvider } from '@/features/register'
import { BlocksApiProvider, type IBlocksApi } from '@/features/block-user'
import { type IRemoveFriendApi, RemoveFriendApiProvider } from '@/features/remove-friend'
import {
  type ISendFriendRequestApi,
  SendFriendRequestApiProvider,
} from '@/features/send-friend-request'
import { type ITotpLoginApi, TotpLoginApiProvider } from '@/features/totp-login'
import { AccountSessionsApiProvider, type IAccountSessionsApi } from '@/entities/account-session'
import { type ISecurityEventsApi, SecurityEventsApiProvider } from '@/entities/security-event'
import { CameraProvider, type ICamera } from '@/features/scan-fingerprint'
import { type ITotpSetupApi, TotpSetupApiProvider } from '@/features/totp-setup'
import { type IVerifyEmailApi, VerifyEmailApiProvider } from '@/features/verify-email'
import { type IStartDirectApi, StartDirectApiProvider } from '@/features/start-direct-conversation'
import { type IRemoveMemberApi, RemoveMemberApiProvider } from '@/features/remove-group-member'
import { type IRenameGroupApi, RenameGroupApiProvider } from '@/features/rename-group'
import { type ISendMessageApi, SendMessageApiProvider } from '@/features/send-message'
import { type ISendReceiptsApi, SendReceiptsApiProvider } from '@/features/send-receipts'

/** Les ports des tranches ; la racine de composition leur donne leurs adaptateurs, les tests des doublures. */
export interface Apis {
  readonly session: ISessionApi
  readonly authority: IAuthorityApi
  readonly keys: IKeysApi
  readonly passwordBlocklist: IPasswordBlocklist
  readonly usernameAvailability: IUsernameAvailabilityApi
  readonly oauthProviders: IOAuthProvidersApi
  readonly login: ILoginApi
  readonly register: IRegisterApi
  readonly oauthRegistration: IOAuthRegistrationApi
  readonly verifyEmail: IVerifyEmailApi
  readonly totpLogin: ITotpLoginApi
  readonly totpSetup: ITotpSetupApi
  readonly accountSessions: IAccountSessionsApi
  readonly securityEvents: ISecurityEventsApi
  /** KEY-53, ADR 0059 : la caméra qui lit le QR d'une empreinte. */
  readonly camera: ICamera
  readonly passwordReset: IPasswordResetApi
  readonly logout: ILogoutApi
  readonly loginMethods: ILoginMethodsApi
  readonly reauth: IReauthApi
  readonly profile: IProfileApi
  readonly passwordChange: IPasswordChangeApi
  readonly linkIdentity: ILinkIdentityApi
  readonly deleteAccount: IDeleteAccountApi
  readonly emailChange: IEmailChangeApi
  readonly friends: IFriendsApi
  readonly sendFriendRequest: ISendFriendRequestApi
  readonly answerFriendRequest: IAnswerFriendRequestApi
  readonly removeFriend: IRemoveFriendApi
  readonly conversations: IConversationsApi
  readonly readPointer: IReadPointerApi
  readonly startDirect: IStartDirectApi
  readonly createGroup: ICreateGroupApi
  readonly addMembers: IAddMembersApi
  readonly renameGroup: IRenameGroupApi
  readonly removeMember: IRemoveMemberApi
  readonly leaveGroup: ILeaveGroupApi
  readonly realtime: IRealtimeApi
  readonly messages: IMessagesApi
  readonly sendMessage: ISendMessageApi
  readonly sendReceipts: ISendReceiptsApi
  readonly preferences: IPreferencesApi
  readonly privacy: IPrivacyApi
  readonly blocks: IBlocksApi
}

interface ApiProvidersProps {
  readonly apis: Apis
  readonly children: ReactNode
}

type Layer = (children: ReactNode) => ReactNode

/** Injecte chaque port dans sa tranche (ADR 0024, point 7) ; le premier fournisseur est le plus extérieur. */
export function ApiProviders({ apis, children }: ApiProvidersProps) {
  const layers: readonly Layer[] = [
    (inner) => <SessionApiProvider api={apis.session}>{inner}</SessionApiProvider>,
    (inner) => <PreferencesApiProvider api={apis.preferences}>{inner}</PreferencesApiProvider>,
    (inner) => <PrivacyApiProvider api={apis.privacy}>{inner}</PrivacyApiProvider>,
    (inner) => <RealtimeApiProvider api={apis.realtime}>{inner}</RealtimeApiProvider>,
    (inner) => <MessagesApiProvider api={apis.messages}>{inner}</MessagesApiProvider>,
    (inner) => <SendMessageApiProvider api={apis.sendMessage}>{inner}</SendMessageApiProvider>,
    (inner) => <SendReceiptsApiProvider api={apis.sendReceipts}>{inner}</SendReceiptsApiProvider>,
    (inner) => <AuthorityApiProvider api={apis.authority}>{inner}</AuthorityApiProvider>,
    (inner) => <KeysApiProvider api={apis.keys}>{inner}</KeysApiProvider>,
    (inner) => (
      <PasswordBlocklistProvider api={apis.passwordBlocklist}>{inner}</PasswordBlocklistProvider>
    ),
    (inner) => (
      <UsernameAvailabilityApiProvider api={apis.usernameAvailability}>
        {inner}
      </UsernameAvailabilityApiProvider>
    ),
    (inner) => (
      <OAuthProvidersApiProvider api={apis.oauthProviders}>{inner}</OAuthProvidersApiProvider>
    ),
    (inner) => <LoginApiProvider api={apis.login}>{inner}</LoginApiProvider>,
    (inner) => <RegisterApiProvider api={apis.register}>{inner}</RegisterApiProvider>,
    (inner) => (
      <OAuthRegistrationApiProvider api={apis.oauthRegistration}>
        {inner}
      </OAuthRegistrationApiProvider>
    ),
    (inner) => <VerifyEmailApiProvider api={apis.verifyEmail}>{inner}</VerifyEmailApiProvider>,
    (inner) => <TotpLoginApiProvider api={apis.totpLogin}>{inner}</TotpLoginApiProvider>,
    (inner) => <TotpSetupApiProvider api={apis.totpSetup}>{inner}</TotpSetupApiProvider>,
    (inner) => (
      <AccountSessionsApiProvider api={apis.accountSessions}>{inner}</AccountSessionsApiProvider>
    ),
    (inner) => (
      <SecurityEventsApiProvider api={apis.securityEvents}>{inner}</SecurityEventsApiProvider>
    ),
    (inner) => <CameraProvider api={apis.camera}>{inner}</CameraProvider>,
    (inner) => (
      <PasswordResetApiProvider api={apis.passwordReset}>{inner}</PasswordResetApiProvider>
    ),
    (inner) => <LogoutApiProvider api={apis.logout}>{inner}</LogoutApiProvider>,
    (inner) => <LoginMethodsApiProvider api={apis.loginMethods}>{inner}</LoginMethodsApiProvider>,
    (inner) => <ReauthApiProvider api={apis.reauth}>{inner}</ReauthApiProvider>,
    (inner) => <ProfileApiProvider api={apis.profile}>{inner}</ProfileApiProvider>,
    (inner) => (
      <PasswordChangeApiProvider api={apis.passwordChange}>{inner}</PasswordChangeApiProvider>
    ),
    (inner) => <LinkIdentityApiProvider api={apis.linkIdentity}>{inner}</LinkIdentityApiProvider>,
    (inner) => (
      <DeleteAccountApiProvider api={apis.deleteAccount}>{inner}</DeleteAccountApiProvider>
    ),
    (inner) => <EmailChangeApiProvider api={apis.emailChange}>{inner}</EmailChangeApiProvider>,
    (inner) => <FriendsApiProvider api={apis.friends}>{inner}</FriendsApiProvider>,
    (inner) => (
      <ConversationsApiProvider api={apis.conversations}>{inner}</ConversationsApiProvider>
    ),
    (inner) => <ReadPointerApiProvider api={apis.readPointer}>{inner}</ReadPointerApiProvider>,
    (inner) => <StartDirectApiProvider api={apis.startDirect}>{inner}</StartDirectApiProvider>,
    (inner) => <CreateGroupApiProvider api={apis.createGroup}>{inner}</CreateGroupApiProvider>,
    (inner) => <AddMembersApiProvider api={apis.addMembers}>{inner}</AddMembersApiProvider>,
    (inner) => <RenameGroupApiProvider api={apis.renameGroup}>{inner}</RenameGroupApiProvider>,
    (inner) => <RemoveMemberApiProvider api={apis.removeMember}>{inner}</RemoveMemberApiProvider>,
    (inner) => <LeaveGroupApiProvider api={apis.leaveGroup}>{inner}</LeaveGroupApiProvider>,
    (inner) => (
      <SendFriendRequestApiProvider api={apis.sendFriendRequest}>
        {inner}
      </SendFriendRequestApiProvider>
    ),
    (inner) => (
      <AnswerFriendRequestApiProvider api={apis.answerFriendRequest}>
        {inner}
      </AnswerFriendRequestApiProvider>
    ),
    (inner) => <RemoveFriendApiProvider api={apis.removeFriend}>{inner}</RemoveFriendApiProvider>,
    (inner) => <BlocksApiProvider api={apis.blocks}>{inner}</BlocksApiProvider>,
  ]
  // GRP-10, ADR 0051 : le signataire des actions de groupe, sous le port des messages et le trousseau (CryptoGate).
  return layers.reduceRight<ReactNode>(
    (inner, layer) => layer(inner),
    <GroupOpSigning>{children}</GroupOpSigning>,
  )
}
