import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { LanguageProvider } from './LanguageProvider'
import { useDateFormat } from './useDateFormat'

const DAY_MONTH: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
const DATE = new Date(2026, 11, 3)

describe('shared/i18n : format de date de la langue courante (ACC-05, ADR 0056)', () => {
  it('ACC-05 : le format suit la langue courante', async () => {
    const english = ({ children }: { children: ReactNode }) => (
      <LanguageProvider language="en">{children}</LanguageProvider>
    )
    const fr = await renderHook(() => useDateFormat(DAY_MONTH))
    const en = await renderHook(() => useDateFormat(DAY_MONTH), { wrapper: english })

    expect(fr.result.current.format(DATE)).toBe('3 déc.')
    expect(en.result.current.format(DATE)).toBe('Dec 3')
  })

  it('ACC-05 : le même format est rendu d’un rendu à l’autre, sans être recréé', async () => {
    const { result, rerender } = await renderHook(() => useDateFormat(DAY_MONTH))
    const first = result.current

    await rerender()

    expect(result.current).toBe(first)
  })
})
