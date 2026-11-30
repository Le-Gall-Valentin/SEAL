import { afterEach, describe, expect, it, vi } from 'vitest'

const requestNoContent = vi.fn<(path: string, options?: unknown) => Promise<void>>()

vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api')>()),
  requestNoContent: (path: string, options?: unknown) => requestNoContent(path, options),
}))

const { readPointerApi } = await import('./readPointerApi')

const ID = '0193a1b2-0000-7000-8000-000000000003'

describe('entities/conversation : pointeur de lecture (CNV-08)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('CNV-08 : POST /read avec upToServerSeq, 204 attendu', async () => {
    requestNoContent.mockResolvedValue(undefined)

    await readPointerApi.markRead(ID, 42)

    expect(requestNoContent).toHaveBeenCalledWith(`/api/v1/conversations/${ID}/read`, {
      method: 'POST',
      body: { upToServerSeq: 42 },
    })
  })
})
