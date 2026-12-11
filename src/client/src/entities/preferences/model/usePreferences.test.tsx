import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { IPreferencesApi } from '../api/IPreferencesApi'
import { DEFAULT_PREFERENCES } from './defaults'
import { PreferencesApiProvider } from './preferencesPort'
import { usePreferences } from './usePreferences'

describe('entities/preferences : lecture (ACC-05, ADR 0056)', () => {
  afterEach(() => {
    focusManager.setFocused(undefined)
  })

  it('ACC-05 : au retour du focus, les préférences sont relues, même fraîches (un autre onglet a pu les changer)', async () => {
    const preferences = vi.fn<IPreferencesApi['preferences']>(() =>
      Promise.resolve(DEFAULT_PREFERENCES),
    )
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <PreferencesApiProvider api={{ preferences, save: (next) => Promise.resolve(next) }}>
          {children}
        </PreferencesApiProvider>
      </QueryClientProvider>
    )
    const { result } = await renderHook(() => usePreferences(), { wrapper })
    await expect.poll(() => result.current.data).toEqual(DEFAULT_PREFERENCES)

    focusManager.setFocused(false)
    focusManager.setFocused(true)

    await expect.poll(() => preferences.mock.calls.length).toBe(2)
  })

  it('ACC-05 : désactivée (anonyme), aucune lecture', async () => {
    const preferences = vi.fn<IPreferencesApi['preferences']>()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        <PreferencesApiProvider api={{ preferences, save: (next) => Promise.resolve(next) }}>
          {children}
        </PreferencesApiProvider>
      </QueryClientProvider>
    )

    await renderHook(() => usePreferences(false), { wrapper })

    expect(preferences).not.toHaveBeenCalled()
  })
})
