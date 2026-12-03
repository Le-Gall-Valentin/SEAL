import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring'
import type { MessageView } from '@/entities/message'
import type { Keyring, KeyStore } from '@/shared/crypto'
import { ClockProvider } from '@/shared/lib'
import type { ISendReceiptsApi, OutgoingReceipt } from '../api/sendReceiptsApi'
import { SendReceiptsApiProvider } from './sendReceiptsPort'
import { useReceiptSender } from './useReceiptSender'

// NR-04 : la signature est éprouvée dans shared/crypto ; ici, l'accusé signé dit ce qui a été demandé.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  ownCertificateSerial: () => Promise.resolve('EBESExQVFhcYGRobHB0eHw'),
  signReceipt: (_keyring: unknown, request: { readonly payloadHash: Uint8Array }) =>
    Promise.resolve({ ...request, recipientId: ME, payloadHash: 'h', signature: 's' }),
}))

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const START = 1_764_400_000_000

function view(serverSeq: number, senderId = BOB): MessageView {
  return {
    messageId: `0193a1b2-0000-7000-8000-00000000000${String(serverSeq)}`,
    serverSeq,
    serverReceivedAt: START,
    status: 'verified',
    senderId,
    claimedSenderId: senderId,
    body: 'texte',
    signerIkPublic: null,
    payloadHash: new Uint8Array(32),
    recipientIds: [ME, BOB],
  }
}

function setup(options: { readonly keyring?: Keyring | undefined; readonly fail?: boolean } = {}) {
  const batches: (readonly OutgoingReceipt[])[] = []
  const clock = {
    at: START,
    now() {
      return this.at
    },
  }
  const api: ISendReceiptsApi = {
    send: (receipts) => {
      batches.push(receipts)
      return options.fail === true ? Promise.reject(new Error('coupé')) : Promise.resolve()
    },
  }
  const store = {
    loadKeyring: () =>
      Promise.resolve('keyring' in options ? options.keyring : ({ userId: ME } as Keyring)),
  } as unknown as KeyStore
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ClockProvider clock={clock}>
        <KeyStoreProvider api={store}>
          <SendReceiptsApiProvider api={api}>{children}</SendReceiptsApiProvider>
        </KeyStoreProvider>
      </ClockProvider>
    </QueryClientProvider>
  )
  return { batches, clock, wrapper }
}

const kinds = (batches: (readonly OutgoingReceipt[])[]) =>
  batches.flat().map((receipt) => [receipt.kind, receipt.messageId])

describe('features/send-receipts : le lecteur accuse ses messages (NR-04, ADR 0049 décisions 9 et 10)', () => {
  it('NR-04 : DELIVERED et READ jusqu’au pointeur, en un lot signé, une seule fois ; rien pour ses messages', async () => {
    const { batches, wrapper } = setup()
    const messages = [view(1), view(2), view(3, ME)]

    const { rerender } = await renderHook(
      () => {
        useReceiptSender(CONV, messages, ME, 1)
      },
      {
        wrapper,
      },
    )

    await expect
      .poll(() => kinds(batches))
      .toEqual([
        [1, messages[0]?.messageId],
        [2, messages[0]?.messageId],
        [1, messages[1]?.messageId],
      ])
    expect(batches).toHaveLength(1)
    expect(batches[0]?.[0]).toMatchObject({
      conversationId: CONV,
      recipientCertSerial: 'EBESExQVFhcYGRobHB0eHw',
      at: START,
    })
    await rerender()
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(batches).toHaveLength(1)
  })

  it('AUTH-52 : sans action depuis une minute, DELIVERED part mais READ attend la prochaine action', async () => {
    const { batches, clock, wrapper } = setup()
    const first = view(1)
    const { rerender } = await renderHook(
      (props?: { readonly upTo: number | null }) => {
        useReceiptSender(CONV, [first], ME, props?.upTo ?? null)
      },
      { wrapper, initialProps: { upTo: null as number | null } },
    )
    await expect.poll(() => kinds(batches)).toEqual([[1, first.messageId]])
    clock.at += 61_000

    await rerender({ upTo: 1 })
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(kinds(batches)).toEqual([[1, first.messageId]])
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect
      .poll(() => kinds(batches))
      .toEqual([
        [1, first.messageId],
        [2, first.messageId],
      ])
  })

  it('NR-04 : sans trousseau sur l’appareil, rien ne part (échec fermé), et rien ne boucle', async () => {
    const { batches, wrapper } = setup({ keyring: undefined })

    await renderHook(
      () => {
        useReceiptSender(CONV, [view(1)], ME, 1)
      },
      { wrapper },
    )
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(batches).toEqual([])
  })

  it('A10 : un envoi en échec se retente trois fois de suite au plus, jamais en boucle', async () => {
    const { batches, wrapper } = setup({ fail: true })

    await renderHook(
      () => {
        useReceiptSender(CONV, [view(1)], ME, null)
      },
      { wrapper },
    )

    await expect.poll(() => batches.length, { timeout: 5_000 }).toBe(4)
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    expect(batches).toHaveLength(4)
  })
})
