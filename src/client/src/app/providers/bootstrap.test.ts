import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFERENCES, DEFAULT_PRIVACY } from '@/entities/preferences'
import type { Apis } from './ApiProviders'
import { bootstrap } from './bootstrap'

function apisWith(reloadCsrf: () => Promise<void>): Apis {
  const never = () => Promise.reject(new Error('non attendu'))
  return {
    session: { me: never, reloadCsrf },
    authority: {
      fetchAuthority: never,
      fetchRevocationList: never,
      fetchTreeHead: never,
      fetchInclusion: never,
      fetchConsistency: never,
    },
    keys: {
      createChallenge: never,
      publishIdentity: never,
      resetIdentity: never,
      publishSubkey: never,
      readVault: never,
      saveVault: never,
      regenerateRecoveryKey: never,
      readOwnKeys: never,
    },
    passwordBlocklist: { load: never },
    login: { login: never },
    usernameAvailability: { usernameAvailability: never },
    oauthProviders: { providers: never },
    register: { register: never },
    oauthRegistration: { pending: never, complete: never },
    verifyEmail: { verify: never, resend: never, changeEmail: never },
    totpLogin: { verify: never },
    totpSetup: { setup: never, enable: never, disable: never, regenerateRecoveryCodes: never },
    accountSessions: { sessions: never, revoke: never, revokeOthers: never },
    securityEvents: { page: never },
    camera: { open: never },
    passwordReset: { request: never, inspect: never, confirm: never },
    logout: { logout: never },
    loginMethods: { loginMethods: never },
    reauth: { reauthenticate: never, reauthenticateWithCode: never },
    profile: { changeDisplayName: never },
    passwordChange: { changePassword: never },
    linkIdentity: { startLink: never, navigate: () => undefined, unlink: never },
    deleteAccount: {
      reauthenticate: never,
      conversations: never,
      leave: never,
      deleteAccount: never,
      leaveApp: () => undefined,
    },
    emailChange: { request: never, confirm: never },
    friends: { friends: never, receivedRequests: never, sentRequests: never },
    sendFriendRequest: { send: never },
    answerFriendRequest: { accept: never, decline: never, revoke: never },
    removeFriend: { unfriend: never },
    conversations: { list: never, get: never },
    readPointer: { markRead: never },
    startDirect: { openDirect: never },
    createGroup: { createGroup: never },
    addMembers: { admit: never },
    renameGroup: { rename: never },
    removeMember: { exclude: never },
    leaveGroup: { leave: never },
    sendMessage: {
      transmit: () => Promise.reject(new Error('non attendu')),
      typing: () => Promise.resolve(),
    },
    sendReceipts: { send: () => Promise.resolve() },
    preferences: {
      preferences: () => Promise.resolve(DEFAULT_PREFERENCES),
      save: (preferences) => Promise.resolve(preferences),
    },
    privacy: {
      privacy: () => Promise.resolve(DEFAULT_PRIVACY),
      save: (privacy) => Promise.resolve(privacy),
    },
    blocks: { block: never, unblock: never, blocked: () => Promise.resolve([]) },
    messages: {
      history: () => Promise.resolve({ items: [], next: null }),
      certificate: () => Promise.resolve(undefined),
      userKeys: () => Promise.resolve(undefined),
      receipts: () => Promise.resolve([]),
      groupOps: () => Promise.resolve({ items: [], next: null }),
    },
    realtime: {
      connect: () => () => undefined,
      send: () => Promise.reject(new Error('hors ligne')),
    },
  }
}

describe('Racine de composition : démarrage', () => {
  it('AUTH-60 : le jeton CSRF est rechargé au démarrage, par le port de la session', () => {
    const reloadCsrf = vi.fn(() => Promise.resolve())

    bootstrap(apisWith(reloadCsrf))

    expect(reloadCsrf).toHaveBeenCalledTimes(1)
  })

  it('AUTH-60 : un échec est sans suite, la première requête non sûre rechargera le jeton', async () => {
    const failure = Promise.reject(new Error('réseau'))
    const reloadCsrf = vi.fn(() => failure)

    expect(() => {
      bootstrap(apisWith(reloadCsrf))
    }).not.toThrow()
    await expect(failure).rejects.toThrow('réseau')
  })
})
