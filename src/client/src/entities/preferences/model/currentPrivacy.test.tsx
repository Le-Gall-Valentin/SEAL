import { expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useCurrentPrivacy } from './currentPrivacy'

it('NR-04, ACC-06 : sans fournisseur, la confidentialité n’est pas lue (null) : aucun READ ne part', async () => {
  const { result } = await renderHook(() => useCurrentPrivacy())

  expect(result.current).toBeNull()
})
