import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { CurrentPrivacyProvider, DEFAULT_PRIVACY, type Privacy } from '@/entities/preferences'
import { ClockProvider } from '@/shared/lib'
import type { ISendMessageApi } from '../api/sendMessageApi'
import { SendMessageApiProvider } from './sendMessagePort'
import { TYPING_INTERVAL_MS, useTypingSignal } from './useTypingSignal'

const CONVERSATION = '0193a1b2-0000-7000-8000-0000000000c1'

async function setup(privacy: Privacy | null, typing: ISendMessageApi['typing']) {
  const sent: string[] = []
  const clock = { at: 1_000_000, now: () => clock.at }
  const api: ISendMessageApi = {
    transmit: () => Promise.reject(new Error('non attendu')),
    typing: (conversationId) => {
      sent.push(conversationId)
      return typing(conversationId)
    },
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ClockProvider clock={clock}>
      <SendMessageApiProvider api={api}>
        <CurrentPrivacyProvider value={privacy}>{children}</CurrentPrivacyProvider>
      </SendMessageApiProvider>
    </ClockProvider>
  )
  const { result } = await renderHook(() => useTypingSignal(CONVERSATION), { wrapper })
  return {
    signal: () => {
      result.current()
    },
    sent,
    clock,
  }
}

describe('features/send-message : signal de frappe (CNV-09, ADR 0056 décision 7)', () => {
  it('CNV-09 : au plus une trame toutes les 3 secondes pendant la saisie', async () => {
    const { signal, sent, clock } = await setup(DEFAULT_PRIVACY, () => Promise.resolve())
    expect(TYPING_INTERVAL_MS).toBe(3_000)
    signal()
    clock.at += 2_999
    signal()
    expect(sent).toEqual([CONVERSATION])
    clock.at += 1
    signal()
    expect(sent).toEqual([CONVERSATION, CONVERSATION])
  })

  it('CNV-09, ACC-06 : préférence coupée ou pas encore lue, aucune trame (échec fermé)', async () => {
    for (const privacy of [{ ...DEFAULT_PRIVACY, typingIndicators: false }, null]) {
      const { signal, sent } = await setup(privacy, () => Promise.resolve())
      signal()
      expect(sent).toEqual([])
    }
  })

  it('CNV-09, A10 : un envoi en échec (hors ligne) ne laisse aucun rejet non géré', async () => {
    const { signal, sent } = await setup(DEFAULT_PRIVACY, () => Promise.reject(new Error('coupé')))
    signal()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(sent).toEqual([CONVERSATION])
  })
})
