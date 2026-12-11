import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { CurrentPreferencesProvider, DEFAULT_PREFERENCES } from '@/entities/preferences'
import {
  expectReauthReturn,
  isReauthReturnPending,
  isScreenLocked,
  rememberScreenLock,
} from '@/shared/lib'
import { LockProvider, useLock } from './lock'

function State() {
  const { locked } = useLock()
  return <p>{locked ? 'verrouillé' : 'ouvert'}</p>
}

describe('features/lock-screen : verrou de la coque (ACC-05, ADR 0056 décision 4)', () => {
  afterEach(() => {
    vi.useRealTimers()
    rememberScreenLock(false)
  })

  it('ACC-05 : « Verrouiller après 5 minutes », verrouille au bout de 5 minutes sans action, pas avant', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const screen = await render(
      <>
        <CurrentPreferencesProvider value={{ ...DEFAULT_PREFERENCES, lockAfterMinutes: 5 }}>
          <LockProvider>
            <State />
          </LockProvider>
        </CurrentPreferencesProvider>
      </>,
    )

    await vi.advanceTimersByTimeAsync(5 * 60_000 - 1)
    expect(screen.container.textContent).toBe('ouvert')
    await vi.advanceTimersByTimeAsync(1)
    vi.useRealTimers()

    await expect.element(screen.getByText('verrouillé')).toBeVisible()
  })

  it('ACC-05, ADR 0056 (décision 10) : le retour réussi du fournisseur rouvre l’onglet verrouillé et efface ses drapeaux', async () => {
    rememberScreenLock(true)
    expectReauthReturn()

    const screen = await render(
      <>
        <LockProvider
          documentLoad={() => ({ pathname: '/parametres', search: '', navigationType: 'navigate' })}
        >
          <State />
        </LockProvider>
      </>,
    )

    await expect.element(screen.getByText('ouvert')).toBeVisible()
    expect(isScreenLocked()).toBe(false)
    expect(isReauthReturnPending()).toBe(false)
  })

  it('ACC-05, ADR 0056 (décision 10) : Précédent depuis le fournisseur laisse verrouillé, et oublie le départ', async () => {
    rememberScreenLock(true)
    expectReauthReturn()

    const screen = await render(
      <>
        <LockProvider
          documentLoad={() => ({
            pathname: '/parametres',
            search: '',
            navigationType: 'back_forward',
          })}
        >
          <State />
        </LockProvider>
      </>,
    )

    await expect.element(screen.getByText('verrouillé')).toBeVisible()
    expect(isScreenLocked()).toBe(true)
    expect(isReauthReturnPending()).toBe(false)
  })
})
