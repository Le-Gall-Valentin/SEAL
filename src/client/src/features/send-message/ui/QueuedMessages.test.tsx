import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { render, renderHook } from 'vitest-browser-react'
import { OfflineQueueProvider, useOfflineQueue } from '../model/offlineQueueStore'
import { useQueuedIn } from '../model/useQueuedIn'
import { QueuedMessages } from './QueuedMessages'

const A = '0193a1b2-0000-7000-8000-0000000000aa'
const B = '0193a1b2-0000-7000-8000-0000000000bb'

describe('features/send-message : messages en attente dans le fil (MSG-10, maquette Etats-Securite)', () => {
  it('MSG-10 : chaque message de la file s’affiche en bulle sortante « En attente » ; un refus montre sa raison', async () => {
    let queue: ReturnType<typeof useOfflineQueue> | undefined
    function Thread() {
      queue = useOfflineQueue()
      const items = useQueuedIn(A)
      return (
        <ol>
          <QueuedMessages items={items} firstNameOf={() => undefined} variant="large" />
        </ol>
      )
    }
    const screen = await render(
      <OfflineQueueProvider connection="cut">
        <Thread />
      </OfflineQueueProvider>,
    )

    queue?.enqueue(A, 'J’arrive dans dix minutes.')
    queue?.enqueue(B, 'Ailleurs')
    await expect.element(screen.getByText('J’arrive dans dix minutes.')).toBeVisible()
    await expect.element(screen.getByText('En attente')).toBeVisible()
    expect(screen.getByText('Ailleurs').query()).toBeNull()

    const item = queue?.items[0]
    queue?.fail(item?.localId ?? '', { ok: false, reason: 'not_friends' })
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'Vous n’êtes plus amis : vous ne pouvez plus écrire ici. L’historique reste lisible.',
      )
    expect(screen.getByText('En attente').query()).toBeNull()
  })

  it('MSG-10 : sans fournisseur, rien n’attend et rien ne s’affiche', async () => {
    const { result } = await renderHook(() => useOfflineQueue())
    expect(result.current.items).toEqual([])
    const wrapper = ({ children }: { children: ReactNode }) => <ol>{children}</ol>
    const screen = await render(
      <QueuedMessages items={[]} firstNameOf={() => undefined} variant="small" />,
      { wrapper },
    )
    expect(screen.container.querySelectorAll('li')).toHaveLength(0)
  })
})
