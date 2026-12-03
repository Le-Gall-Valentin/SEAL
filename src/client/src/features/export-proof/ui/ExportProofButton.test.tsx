import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { MessageView } from '@/entities/message'
import { ExportProofButton } from './ExportProofButton'

const exports = vi.hoisted(() => ({ asked: [] as unknown[], fail: false }))

vi.mock('../model/useExportProof', () => ({
  useExportProof: () => (view: MessageView) => {
    exports.asked.push(view.messageId)
    return exports.fail ? Promise.reject(new Error('aucune preuve')) : Promise.resolve()
  },
}))

const VIEW = { messageId: '0193a1b2-0000-7000-8000-000000000001' } as MessageView

describe('features/export-proof : bouton « Exporter une preuve » (NR-06, ADR 0049 décision 14)', () => {
  it('NR-06 : le bouton exporte la preuve de son message', async () => {
    const screen = await render(<ExportProofButton conversationId="c" me="me" view={VIEW} />)

    await screen.getByRole('button', { name: 'Exporter une preuve' }).click()

    await expect.poll(() => exports.asked).toEqual([VIEW.messageId])
  })

  it('NR-06 : un export impossible laisse le bouton utilisable', async () => {
    exports.fail = true
    const screen = await render(<ExportProofButton conversationId="c" me="me" view={VIEW} />)
    const button = screen.getByRole('button', { name: 'Exporter une preuve' })

    await button.click()

    await expect.element(button).toHaveAttribute('aria-busy', 'false')
    exports.fail = false
  })

  it('NR-06, ADR 0049 (décision 20) : un export impossible est annoncé, et l’annonce s’efface au nouvel essai réussi', async () => {
    exports.fail = true
    const screen = await render(<ExportProofButton conversationId="c" me="me" view={VIEW} />)
    const button = screen.getByRole('button', { name: 'Exporter une preuve' })

    await button.click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Impossible d’exporter la preuve. Réessayez.')
    exports.fail = false
    await button.click()
    await expect.element(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
