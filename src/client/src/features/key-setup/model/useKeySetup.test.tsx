import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import {
  ForeignIdentityError,
  type IKeysApi,
  InvalidVaultError,
  KEYS_LOCK,
  KeysApiProvider,
  KeyStoreProvider,
  prepareReset,
  regenerateRecovery,
  resetIdentity,
  OutdatedVdkError,
  setupKeys,
  StaleVaultError,
} from '@/entities/keyring'
import {
  generateKeyring,
  generateRecoveryKey,
  type KeyStore,
  type NewKeyring,
  openKeyStore,
} from '@/shared/crypto'
import { ApiError, NetworkError, withLock } from '@/shared/lib'
import { type KeySudoOptions, useKeySetup } from './useKeySetup'

vi.mock('@/entities/keyring', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/entities/keyring')>()),
  setupKeys: vi.fn(),
  prepareReset: vi.fn(),
  resetIdentity: vi.fn(),
  regenerateRecovery: vi.fn(),
}))

const OWNER = { userId: '0192f7a1-ffff-7000-8000-00000000a11c', username: 'valentin.dupont' }
const calls: string[] = []

/** Toute requête est notée : aucune ne doit partir avant « Terminer ». */
const api = new Proxy({} as IKeysApi, {
  get: (_target, method: string) => () => {
    calls.push(method)
    return Promise.reject(new Error('non attendu'))
  },
})

let opened = 0

async function freshStore(): Promise<KeyStore> {
  opened += 1
  return openKeyStore(`seal-key-setup-test-${String(Date.now())}-${String(opened)}`)
}

async function renderSetup(
  store: KeyStore,
  onDone: () => void,
  sudo?: KeySudoOptions,
  client = new QueryClient(),
) {
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <KeysApiProvider api={api}>
        <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
      </KeysApiProvider>
    </QueryClientProvider>
  )
  return renderHook(() => useKeySetup(OWNER, onDone, sudo), { wrapper })
}

afterEach(() => {
  calls.length = 0
  vi.mocked(setupKeys).mockReset()
  vi.mocked(prepareReset).mockReset()
  vi.mocked(resetIdentity).mockReset()
  vi.mocked(regenerateRecovery).mockReset()
})

/** Les deux groupes tirés, ressaisis justes : « Terminer » devient possible. */
async function confirm(result: { readonly current: ReturnType<typeof useKeySetup> }) {
  await expect.poll(() => result.current.ready).toBe(true)
  const [first, second] = result.current.picked
  result.current.type(0, result.current.groups[first] ?? '')
  result.current.type(1, result.current.groups[second] ?? '')
  await expect.poll(() => result.current.confirmed).toBe(true)
}

/** Vrai si un autre onglet obtiendrait le verrou des clés tout de suite. */
async function lockIsFree(): Promise<boolean> {
  return navigator.locks.request(KEYS_LOCK, { ifAvailable: true }, (lock) => lock !== null)
}

describe('KEY-02, KEY-30 : Dialogue-Cle-Recuperation, modèle', () => {
  it('KEY-02, KEY-30 : rien n’est envoyé avant « Terminer », et seuls les deux groupes tirés confirment la clé', async () => {
    const { result } = await renderSetup(await freshStore(), () => undefined)
    await expect.poll(() => result.current.ready).toBe(true)
    const [first, second] = result.current.picked

    expect(result.current.groups).toHaveLength(8)
    expect(first).not.toBe(second)
    result.current.type(0, 'ZZZZ')
    await expect.poll(() => result.current.mismatch(0)).toBe(true)
    result.current.type(0, (result.current.groups[first] ?? '').toLowerCase())
    result.current.type(1, result.current.groups[second] ?? '')
    await expect.poll(() => result.current.confirmed).toBe(true)
    expect(result.current.mismatch(0)).toBe(false)
    expect(calls).toEqual([])
    expect(setupKeys).not.toHaveBeenCalled()
  })

  it('ADR 0029 : « Terminer » génère le trousseau une fois, le garde après un échec, puis rend la main', async () => {
    const onDone = vi.fn()
    vi.mocked(setupKeys).mockRejectedValueOnce(new NetworkError()).mockResolvedValueOnce('done')
    const { result } = await renderSetup(await freshStore(), onDone)
    await expect.poll(() => result.current.ready).toBe(true)
    const [first, second] = result.current.picked
    result.current.type(0, result.current.groups[first] ?? '')
    result.current.type(1, result.current.groups[second] ?? '')
    await expect.poll(() => result.current.confirmed).toBe(true)

    result.current.finish()
    await expect.poll(() => result.current.failure).toEqual({ kind: 'network' })
    result.current.finish()
    await expect.poll(() => onDone.mock.calls.length).toBe(1)

    const [firstPending, secondPending] = vi
      .mocked(setupKeys)
      .mock.calls.map(([, pending]) => pending)
    expect(secondPending).toBe(firstPending)
    expect(firstPending?.keyring.userId).toBe(OWNER.userId)
  })

  it('ADR 0029 : le verrou des clés est tenu pendant le dialogue et rendu à la fin', async () => {
    vi.mocked(setupKeys).mockResolvedValueOnce('done')
    const { result } = await renderSetup(await freshStore(), () => undefined)
    await expect.poll(() => result.current.ready).toBe(true)
    let waited = false
    const waiting = withLock(KEYS_LOCK, () => {
      waited = true
      return Promise.resolve()
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(waited).toBe(false)

    const [first, second] = result.current.picked
    result.current.type(0, result.current.groups[first] ?? '')
    result.current.type(1, result.current.groups[second] ?? '')
    await expect.poll(() => result.current.confirmed).toBe(true)
    result.current.finish()

    await waiting
    expect(waited).toBe(true)
  })

  it('ADR 0029 : un trousseau créé par un autre onglet pendant l’attente ferme le dialogue sans montrer de clé', async () => {
    const store = await freshStore()
    const { keyring } = await generateKeyring(OWNER.userId, generateRecoveryKey(), Date.now())
    await store.saveKeyring(keyring)
    const onDone = vi.fn()

    const { result } = await renderSetup(store, onDone)

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(result.current.ready).toBe(false)
  })

  it('ADR 0029, point 3 : un retour du focus pendant « Terminer » ne rend ni le verrou ni la main avant la fin', async () => {
    const onDone = vi.fn()
    let finishSetup: () => void = () => undefined
    vi.mocked(setupKeys).mockImplementationOnce(async ({ store }, pending) => {
      await store.saveKeyring(pending.keyring)
      await new Promise<void>((resolve) => {
        finishSetup = resolve
      })
      return 'done'
    })
    const { result } = await renderSetup(await freshStore(), onDone)
    await confirm(result)

    result.current.finish()
    await expect.poll(() => result.current.saving).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 20))
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(onDone).not.toHaveBeenCalled()
    expect(await lockIsFree()).toBe(false)
    finishSetup()
    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    focusManager.setFocused(undefined)
  })

  it('ADR 0029, point 2 : deux « Terminer » avant le rendu suivant ne lancent qu’une sauvegarde', async () => {
    vi.mocked(setupKeys).mockResolvedValue('done')
    const { result } = await renderSetup(await freshStore(), () => undefined)
    await confirm(result)

    result.current.finish()
    result.current.finish()

    await expect.poll(() => vi.mocked(setupKeys).mock.calls.length).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(setupKeys).toHaveBeenCalledOnce()
  })

  it('ADR 0029, point 5 : un certificat d’une autre identité ou un coffre rejoué rendent la main à la zone du compte', async () => {
    for (const error of [new ForeignIdentityError(), new StaleVaultError()]) {
      const onDone = vi.fn()
      vi.mocked(setupKeys).mockRejectedValueOnce(error)
      const { result, unmount } = await renderSetup(await freshStore(), onDone)
      await confirm(result)

      result.current.finish()

      await expect.poll(() => onDone.mock.calls.length).toBe(1)
      expect(await lockIsFree()).toBe(true)
      await unmount()
    }
  })

  it('ADR 0029, point 12 : à la première connexion, un 403 REAUTH_REQUIRED est une erreur inattendue, pas une relance', async () => {
    vi.mocked(setupKeys).mockRejectedValueOnce(new ApiError(403, 'REAUTH_REQUIRED'))
    const { result } = await renderSetup(await freshStore(), () => undefined)
    await confirm(result)

    result.current.finish()

    await expect.poll(() => result.current.failure).toEqual({ kind: 'unexpected' })
  })

  it('ADR 0029, point 12 : une erreur réseau garde son texte, toute autre erreur est inattendue', async () => {
    vi.mocked(setupKeys).mockRejectedValueOnce(new Error('IndexedDB indisponible'))
    const { result } = await renderSetup(await freshStore(), () => undefined)
    await confirm(result)

    result.current.finish()

    await expect.poll(() => result.current.failure).toEqual({ kind: 'unexpected' })
  })

  it('ADR 0029, point 3 : un trousseau illisible sur l’appareil rend le verrou et la main, sans page blanche', async () => {
    const store = await freshStore()
    const onDone = vi.fn()

    await renderSetup(
      { ...store, loadKeyring: () => Promise.reject(new Error('IndexedDB indisponible')) },
      onDone,
    )

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(await lockIsFree()).toBe(true)
  })
})

describe('KEY-34, ADR 0036 : Dialogue-Cle-Recuperation à la réinitialisation de l’identité', () => {
  /** Identité préparée : un vrai trousseau ; prepareReset et resetIdentity sont des doublures. */
  let PREPARED: NewKeyring

  beforeAll(async () => {
    PREPARED = await generateKeyring(OWNER.userId, generateRecoveryKey(), Date.now())
  })

  it('KEY-34 : « Terminer » prépare la nouvelle identité puis l’envoie ; setupKeys n’est jamais appelé', async () => {
    const onDone = vi.fn()
    vi.mocked(prepareReset).mockResolvedValue(PREPARED)
    vi.mocked(resetIdentity).mockResolvedValue('done')
    const { result } = await renderSetup(await freshStore(), onDone, {
      action: 'reset',
      onReauthRequired: vi.fn(),
    })
    await confirm(result)
    expect(prepareReset).not.toHaveBeenCalled()

    result.current.finish()

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(vi.mocked(resetIdentity).mock.calls[0]?.[1]).toBe(PREPARED)
    expect(setupKeys).not.toHaveBeenCalled()
    expect(await lockIsFree()).toBe(true)
  })

  it('AUTH-55 : 403 REAUTH_REQUIRED passe la main sans erreur affichée ; la relance renvoie la même identité', async () => {
    const onDone = vi.fn()
    const onReauthRequired = vi.fn<(retry: () => void) => void>()
    vi.mocked(prepareReset).mockResolvedValue(PREPARED)
    vi.mocked(resetIdentity)
      .mockRejectedValueOnce(new ApiError(403, 'REAUTH_REQUIRED'))
      .mockResolvedValueOnce('done')
    const { result } = await renderSetup(await freshStore(), onDone, {
      action: 'reset',
      onReauthRequired,
    })
    await confirm(result)

    result.current.finish()
    await expect.poll(() => onReauthRequired.mock.calls.length).toBe(1)
    expect(result.current.failure).toBeNull()
    expect(onDone).not.toHaveBeenCalled()

    onReauthRequired.mock.calls[0]?.[0]()
    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(prepareReset).toHaveBeenCalledTimes(1)
    expect(vi.mocked(resetIdentity).mock.calls.map(([, pending]) => pending)).toEqual([
      PREPARED,
      PREPARED,
    ])
  })

  it('SEC-10, ADR 0036 (point 7) : au-delà de la limite, 429 annoncé avec son délai, et la main n’est pas rendue', async () => {
    const onDone = vi.fn()
    vi.mocked(prepareReset).mockResolvedValue(PREPARED)
    vi.mocked(resetIdentity).mockRejectedValueOnce(
      new ApiError(429, 'RATE_LIMITED', { retryAfterSeconds: 7_200 }),
    )
    const { result } = await renderSetup(await freshStore(), onDone, {
      action: 'reset',
      onReauthRequired: vi.fn(),
    })
    await confirm(result)

    result.current.finish()

    await expect.poll(() => result.current.failure).toEqual({ kind: 'rate-limited', minutes: 120 })
    expect(onDone).not.toHaveBeenCalled()
  })

  it('ADR 0036 : coffre changé entre-temps (taken) rend la main ; une erreur réseau garde son texte', async () => {
    const onDone = vi.fn()
    vi.mocked(prepareReset).mockResolvedValue(PREPARED)
    vi.mocked(resetIdentity)
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce('taken')
    const { result } = await renderSetup(await freshStore(), onDone, {
      action: 'reset',
      onReauthRequired: vi.fn(),
    })
    await confirm(result)

    result.current.finish()
    await expect.poll(() => result.current.failure).toEqual({ kind: 'network' })
    result.current.finish()

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
  })
})

describe('KEY-35, ADR 0054 (décision 2) : Dialogue-Cle-Recuperation à la régénération de la clé', () => {
  /** L'appareil tient déjà un trousseau : c'est lui que la nouvelle clé protégera. */
  async function storeWithKeyring(): Promise<KeyStore> {
    const store = await freshStore()
    const { keyring } = await generateKeyring(OWNER.userId, generateRecoveryKey(), Date.now())
    await store.saveKeyring(keyring)
    return store
  }

  function regenerate(onReauthRequired = vi.fn<(retry: () => void) => void>()): KeySudoOptions {
    return { action: 'regenerate', onReauthRequired }
  }

  it('KEY-35 : le trousseau de l’appareil ne ferme pas le dialogue ; rien n’est envoyé avant « Terminer »', async () => {
    const onDone = vi.fn()
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate())

    await confirm(result)

    expect(onDone).not.toHaveBeenCalled()
    expect(calls).toEqual([])
    expect(regenerateRecovery).not.toHaveBeenCalled()
  })

  it('KEY-35 : sans trousseau sur l’appareil, rien à régénérer : le verrou et la main sont rendus sans montrer de clé', async () => {
    const onDone = vi.fn()
    const { result } = await renderSetup(await freshStore(), onDone, regenerate())

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(result.current.ready).toBe(false)
    expect(await lockIsFree()).toBe(true)
  })

  it('KEY-35 : « Terminer » protège le coffre par la clé montrée, puis rend la main ; ni setupKeys ni resetIdentity', async () => {
    const onDone = vi.fn()
    vi.mocked(regenerateRecovery).mockResolvedValue()
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
    await confirm(result)

    result.current.finish()

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(vi.mocked(regenerateRecovery).mock.calls[0]?.[1].groups()).toEqual(result.current.groups)
    expect(setupKeys).not.toHaveBeenCalled()
    expect(resetIdentity).not.toHaveBeenCalled()
    expect(await lockIsFree()).toBe(true)
  })

  it('KEY-35, AUTH-55 : 403 REAUTH_REQUIRED passe la main sans erreur ; la relance envoie la même clé', async () => {
    const onDone = vi.fn()
    const onReauthRequired = vi.fn<(retry: () => void) => void>()
    vi.mocked(regenerateRecovery)
      .mockRejectedValueOnce(new ApiError(403, 'REAUTH_REQUIRED'))
      .mockResolvedValueOnce()
    const { result } = await renderSetup(
      await storeWithKeyring(),
      onDone,
      regenerate(onReauthRequired),
    )
    await confirm(result)

    result.current.finish()
    await expect.poll(() => onReauthRequired.mock.calls.length).toBe(1)
    expect(result.current.failure).toBeNull()
    expect(onDone).not.toHaveBeenCalled()

    onReauthRequired.mock.calls[0]?.[0]()
    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    const [first, second] = vi.mocked(regenerateRecovery).mock.calls.map(([, key]) => key)
    expect(second).toBe(first)
  })

  it('KEY-35, échec fermé : un coffre que l’appareil ne relit plus est un échec affiché, la main n’est pas rendue', async () => {
    const onDone = vi.fn()
    vi.mocked(regenerateRecovery).mockRejectedValueOnce(new StaleVaultError())
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
    await confirm(result)

    result.current.finish()

    await expect.poll(() => result.current.failure).toEqual({ kind: 'unexpected' })
    expect(onDone).not.toHaveBeenCalled()
  })

  it('KEY-35 : une erreur réseau garde le texte de l’échec de la sauvegarde et « Terminer » reste possible', async () => {
    const onDone = vi.fn()
    vi.mocked(regenerateRecovery).mockRejectedValueOnce(new NetworkError()).mockResolvedValueOnce()
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
    await confirm(result)

    result.current.finish()
    await expect.poll(() => result.current.failure).toEqual({ kind: 'network' })
    result.current.finish()

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
  })

  it('ADR 0054 (décision 18) : « Annuler » avant « Terminer » rend le verrou et la main, sans rien envoyer', async () => {
    const onDone = vi.fn()
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
    await confirm(result)
    expect(result.current.cancelable).toBe(true)

    result.current.cancel()

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(regenerateRecovery).not.toHaveBeenCalled()
    expect(calls).toEqual([])
    expect(await lockIsFree()).toBe(true)
  })

  it('ADR 0054 (décision 21) : en attente d’un autre onglet, « Annuler » rend la main et abandonne la demande du verrou', async () => {
    const onDone = vi.fn()
    const { promise: otherTabDone, resolve: finishOtherTab } = Promise.withResolvers<undefined>()
    const otherTab = withLock(KEYS_LOCK, () => otherTabDone)
    const { result, unmount } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
    await expect.poll(() => result.current.waiting).toBe(true)
    expect(result.current.cancelable).toBe(true)

    result.current.cancel()
    await unmount()

    expect(onDone).toHaveBeenCalledTimes(1)
    finishOtherTab(undefined)
    await otherTab
    expect(await lockIsFree()).toBe(true)
    expect(regenerateRecovery).not.toHaveBeenCalled()
  })

  it('ADR 0054 (décision 18) : après un refus qui n’a rien écrit (4xx, coffre rejoué, absent ou pris), « Annuler » reste offert', async () => {
    for (const refusal of [
      new ApiError(409, 'VAULT_VERSION_CONFLICT'),
      new StaleVaultError(),
      new InvalidVaultError(),
    ]) {
      const onDone = vi.fn()
      vi.mocked(regenerateRecovery).mockRejectedValueOnce(refusal)
      const { result, unmount } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
      await confirm(result)

      result.current.finish()

      await expect.poll(() => result.current.failure).not.toBeNull()
      expect(result.current.cancelable).toBe(true)
      await unmount()
    }
  })

  it('ADR 0054 (décision 18), échec fermé : après une panne réseau, le coffre a pu être écrit : « Annuler » n’est plus offert', async () => {
    const onDone = vi.fn()
    vi.mocked(regenerateRecovery).mockRejectedValueOnce(new NetworkError())
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate())
    await confirm(result)

    result.current.finish()
    await expect.poll(() => result.current.failure).toEqual({ kind: 'network' })

    expect(result.current.cancelable).toBe(false)
    result.current.cancel()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('KEY-35, ADR 0054 (décisions 17 et 18) : une VDK périmée ferme le dialogue et fait passer le statut à « stale »', async () => {
    const onDone = vi.fn()
    const client = new QueryClient()
    vi.mocked(regenerateRecovery).mockRejectedValueOnce(new OutdatedVdkError())
    const { result } = await renderSetup(await storeWithKeyring(), onDone, regenerate(), client)
    await confirm(result)

    result.current.finish()

    await expect.poll(() => onDone.mock.calls.length).toBe(1)
    expect(client.getQueryData(['keyring', OWNER.userId])).toBe('stale')
    expect(await lockIsFree()).toBe(true)
  })

  it('ADR 0054 (décision 18) : à la première connexion, rien ne s’annule', async () => {
    const { result } = await renderSetup(await freshStore(), vi.fn())
    await expect.poll(() => result.current.ready).toBe(true)

    expect(result.current.cancelable).toBe(false)
  })
})
