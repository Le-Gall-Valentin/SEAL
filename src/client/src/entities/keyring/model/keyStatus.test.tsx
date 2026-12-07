import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { KeyStore } from '@/shared/crypto'
import { ClockProvider, withLock } from '@/shared/lib'
import { KeysApiProvider } from './keysApiPort'
import { completeKeys } from './completeKeys'
import { KEYS_LOCK, recheckKeys, useKeyStatus } from './keyStatus'
import { KeyStoreProvider } from './keyStorePort'
import { fakeKeysServer, type FakeKeysServer } from './testing/fakeKeysServer'
import {
  pinnedStore,
  VECTOR_CERTIFICATE,
  VECTOR_OWNER,
  VECTOR_SUBKEY_CREATED_AT,
  VECTOR_VAULT,
  vectorKeyring,
} from './testing/keyVectors'

const NOW = VECTOR_SUBKEY_CREATED_AT + 60_000

/** Un onglet : son propre cache de requêtes, le serveur et l'appareil partagés. */
async function renderStatus(
  server: FakeKeysServer,
  store: KeyStore,
  now: () => number = () => NOW,
) {
  const client = new QueryClient()
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ClockProvider clock={{ now }}>
        <KeysApiProvider api={server}>
          <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
        </KeysApiProvider>
      </ClockProvider>
    </QueryClientProvider>
  )
  return { client, ...(await renderHook(() => useKeyStatus(VECTOR_OWNER), { wrapper })) }
}

/** Trousseau des vecteurs sur l'appareil, rien de publié : le statut reprend la publication. */
async function interrupted(): Promise<{ server: FakeKeysServer; store: KeyStore }> {
  const server = fakeKeysServer(VECTOR_CERTIFICATE, () => NOW)
  server.vault = VECTOR_VAULT
  const store = await pinnedStore()
  await store.saveKeyring(await vectorKeyring())
  return { server, store }
}

describe('KEY-02, KEY-33 : statut des clés dans la zone du compte (ADR 0029, point 3)', () => {
  it('ADR 0029, point 3 : deux onglets qui lisent le statut ensemble, sous le verrou, ne publient qu’une fois', async () => {
    const { server, store } = await interrupted()

    // Montés l'un après l'autre (act() ne se chevauche pas) : la lecture du premier tient encore le verrou quand le
    // second demande le sien.
    const first = await renderStatus(server, store)
    const second = await renderStatus(server, store)

    await expect.poll(() => first.result.current.status).toBe('ready')
    await expect.poll(() => second.result.current.status).toBe('ready')
    expect(server.calls.filter((call) => call === 'publishIdentity')).toHaveLength(1)
    expect(server.subkeys).toHaveLength(1)
    await first.unmount()
    await second.unmount()
  })

  it('A10 : une première lecture qui échoue n’est pas relancée d’elle-même, et « failed » le dit', async () => {
    const { server, store } = await interrupted()
    server.fail('readOwnKeys', 'before')

    const { result } = await renderStatus(server, store)

    await expect.poll(() => result.current.failed).toBe(true)
    expect(result.current.status).toBeUndefined()
    expect(server.calls).toEqual(['readOwnKeys'])
  })

  it('ADR 0029, point 13 : un verrou tenu par un autre onglet fait attendre, et « waiting » le dit jusqu’au statut', async () => {
    const { server, store } = await interrupted()
    let release: () => void = () => undefined
    const holder = withLock(
      KEYS_LOCK,
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )

    const { result } = await renderStatus(server, store)

    await expect.poll(() => result.current.waiting).toBe(true)
    expect(result.current.status).toBeUndefined()
    release()
    await holder
    await expect.poll(() => result.current.status).toBe('ready')
    expect(result.current.waiting).toBe(false)
  })

  it('ADR 0029, point 10 : une relecture demandée repart de zéro, sans garder l’ancien statut', async () => {
    const server = fakeKeysServer(VECTOR_CERTIFICATE, () => NOW)
    const store = await pinnedStore()
    const { result } = await renderStatus(server, store)
    await expect.poll(() => result.current.status).toBe('setup')

    server.fail('readVault', 'before')
    result.current.reread()

    await expect.poll(() => result.current.failed).toBe(true)
    expect(result.current.status).toBeUndefined()
  })

  it('KEY-34, ADR 0036 point 6 : après CERTIFICATE_REVOKED, la relecture voit un autre certificat servi → foreign', async () => {
    const { server, store } = await interrupted()
    const { client, result } = await renderStatus(server, store)
    await expect.poll(() => result.current.status).toBe('ready')
    server.certificate = { ...VECTOR_CERTIFICATE, ikPublic: 'B'.repeat(43) }

    // Une relecture encore en vol, annulée par recheck, ne doit pas emporter la vérification.
    result.current.reread()
    void recheckKeys(client, VECTOR_OWNER.userId)

    await expect.poll(() => result.current.status).toBe('foreign')
  })

  it('ADR 0047 décision 11, KEY-06 : la même IK servie repasse par la vérification et l’enregistrement du certificat, puis ready', async () => {
    const { server, store } = await interrupted()
    const { client, result } = await renderStatus(server, store)
    await expect.poll(() => result.current.status).toBe('ready')
    const before = server.calls.filter((call) => call === 'readOwnKeys').length

    await recheckKeys(client, VECTOR_OWNER.userId)

    // Une lecture pour comparer, une pour completeKeys (KEY-06 : vérifié, puis enregistré).
    await expect
      .poll(() => server.calls.filter((call) => call === 'readOwnKeys').length)
      .toBe(before + 2)
    await expect.poll(() => result.current.status).toBe('ready')
    await expect(store.loadCertificate(VECTOR_OWNER.userId)).resolves.toMatchObject({
      username: VECTOR_CERTIFICATE.username,
    })
  })

  it('KEY-34 : le marqueur de relecture n’est jamais ramassé par le cache (la fin de session retire toutes les requêtes)', async () => {
    const client = new QueryClient()

    await recheckKeys(client, VECTOR_OWNER.userId)

    const marker = client
      .getQueryCache()
      .find({ queryKey: ['keyring', VECTOR_OWNER.userId, 'recheck'] })
    expect(marker?.options.gcTime).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('KEY-21 : rotation des sous-clés au démarrage des clés prêtes (ADR 0054, décision 10)', () => {
  const DAY_MS = 86_400_000

  /** Clés publiées à NOW, puis l'horloge commune du serveur et de l'appareil avancée à `later`. */
  async function publishedThen(later: number) {
    let now = NOW
    const clock = () => now
    const server = fakeKeysServer(VECTOR_CERTIFICATE, clock)
    server.vault = VECTOR_VAULT
    const store = await pinnedStore()
    await store.saveKeyring(await vectorKeyring())
    await completeKeys({ api: server, store, owner: VECTOR_OWNER, clock: { now: clock } })
    now = later
    server.calls.length = 0
    return { server, store, clock }
  }

  it('KEY-21 : des clés prêtes depuis 30 jours publient une sous-clé neuve en arrière-plan', async () => {
    const { server, store, clock } = await publishedThen(VECTOR_SUBKEY_CREATED_AT + 30 * DAY_MS)

    const { result, unmount } = await renderStatus(server, store, clock)

    await expect.poll(() => result.current.status).toBe('ready')
    await expect.poll(() => server.subkeys.length).toBe(2)
    expect(server.vault?.vaultVersion).toBe(2)
    await unmount()
  })

  it('KEY-21, A10 : une rotation qui échoue laisse les clés prêtes ; elle reprendra à la prochaine entrée', async () => {
    const { server, store, clock } = await publishedThen(VECTOR_SUBKEY_CREATED_AT + 30 * DAY_MS)
    server.fail('readOwnKeys', 'before')

    const { result, unmount } = await renderStatus(server, store, clock)

    await expect.poll(() => server.calls).toEqual(['readOwnKeys'])
    expect(result.current.status).toBe('ready')
    expect(result.current.failed).toBe(false)
    expect(server.subkeys).toHaveLength(1)
    await unmount()
  })
})
