import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { announceSettingsSaved, useSettingsSync } from './settingsSync'

const KEY = ['account', 'privacy'] as const

function wrapperOf(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

describe('ACC-05, ACC-06, ADR 0056 (décision 20) : réglages relus par les autres onglets', () => {
  it('ACC-06 : l’annonce ne porte que la clé des réglages enregistrés, aucun contenu', async () => {
    const listener = new BroadcastChannel('seal-settings')
    const received = new Promise<{ fields: string[]; key: unknown }>((resolve) => {
      listener.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
        resolve({ fields: Object.keys(event.data).sort(), key: event.data.key })
      }
    })

    announceSettingsSaved(KEY)

    const message = await received
    listener.close()
    expect(message).toEqual({ fields: ['key', 'source'], key: ['account', 'privacy'] })
  })

  it('ACC-06 : un enregistrement annoncé par un autre onglet rend les réglages de celui-ci périmés', async () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { readReceipts: false })
    await renderHook(
      () => {
        useSettingsSync()
      },
      { wrapper: wrapperOf(client) },
    )
    const otherTab = new BroadcastChannel('seal-settings')

    otherTab.postMessage({ source: 'autre-onglet', key: ['account', 'privacy'] })

    await expect.poll(() => client.getQueryState(KEY)?.isInvalidated).toBe(true)
    otherTab.close()
  })

  it('ACC-06 : un message d’une autre forme, ou hors des réglages du compte, est ignoré', async () => {
    const client = new QueryClient()
    client.setQueryData(['conversations'], [])
    await renderHook(
      () => {
        useSettingsSync()
      },
      { wrapper: wrapperOf(client) },
    )
    const otherTab = new BroadcastChannel('seal-settings')

    otherTab.postMessage({ source: 'autre-onglet', key: ['conversations'] })
    otherTab.postMessage('account')

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(client.getQueryState(['conversations'])?.isInvalidated).toBe(false)
    otherTab.close()
  })
})
