import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { ApiError, isolate } from '@/shared/lib'
import type { IBlocksApi } from '../model/blocksPort'
import { BlocksApiProvider } from '../model/blocksPort'
import { BlockUserDialog } from './BlockUserDialog'

const CAMILLE = { userId: '0192f7a1-0000-7000-8000-00000000000c', username: 'camille' }

async function show(block: IBlocksApi['block'], onClose = vi.fn()) {
  const screen = await render(
    <QueryClientProvider client={new QueryClient()}>
      <BlocksApiProvider
        api={{ block, unblock: () => Promise.resolve(), blocked: () => Promise.resolve([]) }}
      >
        <BlockUserDialog user={CAMILLE} onClose={onClose} />
      </BlocksApiProvider>
    </QueryClientProvider>,
  )
  return { screen, onClose }
}

describe('FRD-12 : dialogue « Bloquer @x ? » (ADR 0056, point 5)', () => {
  it('FRD-12 : titre, texte et boutons de l’ADR 0056', async () => {
    const { screen } = await show(() => Promise.resolve())

    const dialog = screen.getByRole('alertdialog', { name: `Bloquer @${isolate('camille')} ?` })
    await expect.element(dialog).toBeVisible()
    await expect
      .element(dialog)
      .toHaveAccessibleDescription(
        'Votre amitié et vos invitations en attente sont effacées, et vous ne pourrez plus vous écrire en direct. Les groupes communs ne changent pas.',
      )
    await expect.element(dialog.getByRole('button', { name: 'Annuler' })).toBeVisible()
    await expect.element(dialog.getByRole('button', { name: 'Bloquer' })).toBeVisible()
  })

  it('FRD-12 : « Bloquer » bloque et ferme en le signalant', async () => {
    const block = vi.fn<IBlocksApi['block']>(() => Promise.resolve())
    const { screen, onClose } = await show(block)

    await screen.getByRole('button', { name: 'Bloquer' }).click()

    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalledWith(true)
    })
    expect(block).toHaveBeenCalledExactlyOnceWith(CAMILLE.userId)
  })

  it('FRD-12, A10 : un échec s’affiche, le dialogue reste ouvert', async () => {
    const { screen, onClose } = await show(() =>
      Promise.reject(new ApiError(500, 'INTERNAL_ERROR')),
    )

    await screen.getByRole('button', { name: 'Bloquer' }).click()

    await expect
      .element(screen.getByText('Une erreur inattendue est survenue. Réessayez.'))
      .toBeVisible()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('FRD-12 : « Annuler » ferme sans bloquer', async () => {
    const block = vi.fn<IBlocksApi['block']>()
    const { screen, onClose } = await show(block)

    await screen.getByRole('button', { name: 'Annuler' }).click()

    expect(onClose).toHaveBeenCalledWith(false)
    expect(block).not.toHaveBeenCalled()
  })
})
