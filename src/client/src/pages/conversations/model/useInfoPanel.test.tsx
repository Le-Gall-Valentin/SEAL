import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useInfoPanel } from './useInfoPanel'

const ONE = 'conversation-1'
const TWO = 'conversation-2'

function security(open: boolean) {
  return { open, dismiss: vi.fn() }
}

describe('GRP-03, KEY-52 (ADR 0054 décision 6) : les infos du groupe, aside ou tiroir', () => {
  it('GRP-03 : sur ordinateur, l’aside est ouvert d’emblée, et « Infos du groupe » le referme puis le rouvre', async () => {
    const closed = security(false)
    const { result, act } = await renderHook(() => useInfoPanel(true, ONE, closed))
    expect(result.current).toMatchObject({ open: true, asideShown: true })

    await act(() => {
      result.current.toggle()
    })
    expect(result.current).toMatchObject({ open: false, asideShown: false })
    await act(() => {
      result.current.toggle()
    })
    expect(result.current.open).toBe(true)
  })

  it('KEY-52 : sur ordinateur, « Infos du groupe » remplace le panneau de sécurité ouvert à leur place', async () => {
    const opened = security(true)
    const { result, act } = await renderHook(() => useInfoPanel(true, ONE, opened))
    expect(result.current).toMatchObject({ open: false, asideShown: false })

    await act(() => {
      result.current.toggle()
    })

    expect(opened.dismiss).toHaveBeenCalledOnce()
  })

  it('GRP-03 : ailleurs, le tiroir s’ouvre pour sa conversation, et en changer le referme', async () => {
    const closed = security(false)
    const { result, act, rerender } = await renderHook(
      (props?: { conversationId: string }) => useInfoPanel(false, props?.conversationId, closed),
      { initialProps: { conversationId: ONE } },
    )
    expect(result.current.open).toBe(false)

    await act(() => {
      result.current.toggle()
    })
    expect(result.current.open).toBe(true)
    await rerender({ conversationId: TWO })
    expect(result.current.open).toBe(false)
  })

  it('KEY-52 : ailleurs, le panneau de sécurité ouvert se ferme et le tiroir s’ouvre', async () => {
    const opened = security(true)
    const { result, act } = await renderHook(() => useInfoPanel(false, ONE, opened))

    await act(() => {
      result.current.toggle()
    })

    expect(opened.dismiss).toHaveBeenCalledOnce()
    expect(result.current.open).toBe(true)
  })

  it('WCAG 2.4.3 : fermé sur ordinateur, l’aside rend le focus au bouton qui le rouvre', async () => {
    const button = document.createElement('button')
    document.body.append(button)
    const { result, act } = await renderHook(() => useInfoPanel(true, ONE, security(false)))
    result.current.buttonRef.current = button

    await act(() => {
      result.current.close()
    })

    expect(result.current.open).toBe(false)
    expect(document.activeElement).toBe(button)
    button.remove()
  })

  it('GRP-03 : la comparaison d’une clé referme le tiroir ouvert', async () => {
    const { result, act } = await renderHook(() => useInfoPanel(false, ONE, security(false)))
    await act(() => {
      result.current.toggle()
    })

    await act(() => {
      result.current.closeDrawer()
    })

    expect(result.current.open).toBe(false)
  })
})
