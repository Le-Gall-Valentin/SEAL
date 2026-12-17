// Dans Chromium : sous Node, TanStack Query se croit côté serveur et ne rejoue jamais rien.
import { MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { SECURITY_EVENTS_QUERY_KEY } from '@/entities/security-event'
import { SESSION_QUERY_KEY } from '@/entities/session'
import { ApiError } from '@/shared/lib'
import { createQueryClient } from './queryClient'

describe('Racine de composition : client TanStack Query', () => {
  it('ACC-08, ADR 0058 (décision 10) : toute mutation, réussie ou non, rend le journal de sécurité périmé', async () => {
    const client = createQueryClient()
    for (const outcome of ['ok', 'refus'] as const) {
      client.setQueryData(SECURITY_EVENTS_QUERY_KEY, { pages: [], pageParams: [] })
      const observer = new MutationObserver(client, {
        mutationFn: () =>
          outcome === 'ok' ? Promise.resolve(1) : Promise.reject(new Error('refus')),
      })

      await observer.mutate().catch(() => undefined)

      await vi.waitFor(() => {
        expect(client.getQueryState(SECURITY_EVENTS_QUERY_KEY)?.isInvalidated).toBe(true)
      })
    }
  })

  it("AUTH-16 : une lecture refusée n'est pas rejouée, l'écran suivant s'affiche sans attendre", async () => {
    let calls = 0
    const observer = new QueryObserver(createQueryClient(), {
      queryKey: ['compte'],
      queryFn: () => {
        calls += 1
        return Promise.reject(new Error('401'))
      },
    })

    const status = await new Promise<string>((resolve) => {
      const unsubscribe = observer.subscribe((result) => {
        if (result.status === 'error') {
          unsubscribe()
          resolve(result.status)
        }
      })
    })

    expect(status).toBe('error')
    expect(calls).toBe(1)
  })

  it('AUTH-52, ADR 0043 point 4 : une liste périmée par une trame ne se relit pas au retour du réseau, sans action', async () => {
    const client = createQueryClient()
    // Comme QueryClientProvider : le client suit le focus et le réseau.
    client.mount()
    let calls = 0
    const observer = new QueryObserver(client, {
      queryKey: ['conversations', 'list'],
      queryFn: () => {
        calls += 1
        return Promise.resolve([])
      },
    })
    const unsubscribe = observer.subscribe(() => undefined)
    await vi.waitFor(() => {
      expect(calls).toBe(1)
    })
    await client.invalidateQueries({ queryKey: ['conversations'], refetchType: 'none' })

    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(calls).toBe(1)
    unsubscribe()
    client.unmount()
  })

  it("AUTH-20, SEC-10 : une mutation qui échoue n'est pas rejouée, pour ne pas consommer deux fois la limite de débit", async () => {
    let calls = 0
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: () => {
        calls += 1
        return Promise.reject(new Error('refus'))
      },
    })

    await expect(observer.mutate()).rejects.toThrow('refus')
    expect(calls).toBe(1)
  })

  it.each([
    ['UNAUTHENTICATED', null],
    ['INVALID_CREDENTIALS', 'compte'],
  ] as const)(
    'AUTH-53 : une mutation refusée en %s termine la session seulement si elle est perdue',
    async (code, expected) => {
      const client = createQueryClient()
      client.setQueryData(SESSION_QUERY_KEY, 'compte')
      const observer = new MutationObserver(client, {
        mutationFn: () => Promise.reject(new ApiError(401, code)),
      })

      await expect(observer.mutate()).rejects.toBeInstanceOf(ApiError)
      expect(client.getQueryData(SESSION_QUERY_KEY)).toBe(expected)
    },
  )

  it('AUTH-55, ACC-01, CDC 3 : une mutation qu’aucun écran ne suit plus quitte le cache, et ses variables avec elle', async () => {
    const client = createQueryClient()
    const observer = new MutationObserver(client, {
      mutationFn: (password: string) => Promise.resolve(password.length),
    })

    await observer.mutate('phrase secrète')
    expect(client.getMutationCache().getAll()).toHaveLength(1)
    observer.reset()

    await vi.waitFor(() => {
      expect(client.getMutationCache().getAll()).toHaveLength(0)
    })
  })
})
