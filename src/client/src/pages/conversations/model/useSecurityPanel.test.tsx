import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useSecurityPanel } from './useSecurityPanel'

const ONE = 'conversation-1'
const TWO = 'conversation-2'
const BOB = 'bob'
const CAROL = 'carol'

describe('KEY-52, ADR 0054 (décision 6) : le panneau « Sécurité de la conversation »', () => {
  it('KEY-52 : s’ouvre sur le membre comparé, passe à un autre, puis se referme au second clic sur le même', async () => {
    const { result, act } = await renderHook(() => useSecurityPanel(ONE))

    await act(() => {
      expect(result.current.compare(BOB)).toBe(true)
    })
    expect(result.current).toMatchObject({ open: true, userId: BOB })
    await act(() => {
      expect(result.current.compare(CAROL)).toBe(true)
    })
    expect(result.current.userId).toBe(CAROL)
    await act(() => {
      expect(result.current.compare(CAROL)).toBe(false)
    })
    expect(result.current).toMatchObject({ open: false, userId: undefined })
  })

  it('KEY-52 : changer de conversation le referme', async () => {
    const { result, act, rerender } = await renderHook(
      (props?: { conversationId: string | undefined }) => useSecurityPanel(props?.conversationId),
      { initialProps: { conversationId: ONE } },
    )
    await act(() => {
      result.current.compare(BOB)
    })

    await rerender({ conversationId: TWO })

    expect(result.current.open).toBe(false)
  })

  it('KEY-52 : sans conversation ouverte, rien ne s’ouvre', async () => {
    const { result, act } = await renderHook(() => useSecurityPanel(undefined))

    await act(() => {
      expect(result.current.compare(BOB)).toBe(false)
    })
    expect(result.current.open).toBe(false)
  })

  it('WCAG 2.4.3 : fermé, le panneau rend le focus à la pastille ; remplacé par les infos, il le laisse', async () => {
    const pill = document.createElement('button')
    const elsewhere = document.createElement('button')
    document.body.append(pill, elsewhere)
    const { result, act } = await renderHook(() => useSecurityPanel(ONE))
    result.current.buttonRef.current = pill

    await act(() => {
      result.current.compare(BOB)
    })
    elsewhere.focus()
    await act(() => {
      result.current.dismiss()
    })
    expect(document.activeElement).toBe(elsewhere)

    await act(() => {
      result.current.compare(BOB)
    })
    await act(() => {
      result.current.close()
    })
    expect(document.activeElement).toBe(pill)
    pill.remove()
    elsewhere.remove()
  })
})
