import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/lib'
import { deleteLeavingGroups, deletionFailureOf, usernameConfirmed } from './deletion'

const stale = () => new ApiError(409, 'STALE_GROUP_STATE')

describe('features/delete-account : règles', () => {
  it('ACC-07 : l’identifiant ressaisi se compare normalisé, comme le serveur', () => {
    expect(usernameConfirmed('Valentin.Dupont', 'valentin.dupont')).toBe(true)
    expect(usernameConfirmed('valentin.dupon', 'valentin.dupont')).toBe(false)
    expect(usernameConfirmed(' valentin.dupont', 'valentin.dupont')).toBe(false)
    expect(usernameConfirmed('', 'valentin.dupont')).toBe(false)
  })

  it('ACC-07 : sans groupe, un seul DELETE, aucun départ', async () => {
    const steps = {
      deleteAccount: vi.fn(() => Promise.resolve()),
      activeGroups: vi.fn(() => Promise.resolve(['g1'])),
      leave: vi.fn(() => Promise.resolve()),
    }

    await deleteLeavingGroups(steps)

    expect(steps.deleteAccount).toHaveBeenCalledTimes(1)
    expect(steps.leave).not.toHaveBeenCalled()
  })

  it('ACC-07, ADR 0055 (décision 10) : 409 → LEAVE de chaque groupe, puis nouvel essai', async () => {
    const calls: string[] = []
    let deletes = 0
    await deleteLeavingGroups({
      deleteAccount: () => {
        calls.push('DELETE')
        deletes++
        return deletes === 1 ? Promise.reject(stale()) : Promise.resolve()
      },
      activeGroups: () => {
        calls.push('groupes')
        return Promise.resolve(['g1', 'g2'])
      },
      leave: (id) => {
        calls.push(`LEAVE ${id}`)
        return Promise.resolve()
      },
    })

    expect(calls).toEqual(['DELETE', 'groupes', 'LEAVE g1', 'LEAVE g2', 'DELETE'])
  })

  it('ACC-07 : un nouveau 409 → groupes relus et LEAVE, puis un dernier essai, une fois', async () => {
    const calls: string[] = []
    const groups = [['g1'], ['g3']]
    await expect(
      deleteLeavingGroups({
        deleteAccount: () => {
          calls.push('DELETE')
          return Promise.reject(stale())
        },
        activeGroups: () => Promise.resolve(groups.shift() ?? []),
        leave: (id) => {
          calls.push(`LEAVE ${id}`)
          return Promise.resolve()
        },
      }),
    ).rejects.toMatchObject({ code: 'STALE_GROUP_STATE' })

    expect(calls).toEqual(['DELETE', 'LEAVE g1', 'DELETE', 'LEAVE g3', 'DELETE'])
  })

  it('ACC-07, ADR 0041 : un groupe déjà quitté (404) ne bloque pas ; un autre refus arrête tout', async () => {
    const deleteAccount = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(stale())
      .mockResolvedValueOnce(undefined)
    await deleteLeavingGroups({
      deleteAccount,
      activeGroups: () => Promise.resolve(['g1']),
      leave: () => Promise.reject(new ApiError(404, 'NOT_FOUND')),
    })
    expect(deleteAccount).toHaveBeenCalledTimes(2)

    const second = vi.fn<() => Promise<void>>().mockRejectedValue(stale())
    await expect(
      deleteLeavingGroups({
        deleteAccount: second,
        activeGroups: () => Promise.resolve(['g1']),
        leave: () => Promise.reject(new ApiError(403, 'FORBIDDEN')),
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('ACC-07 : un refus du mode sudo ou du mot de passe ne quitte aucun groupe', async () => {
    const leave = vi.fn(() => Promise.resolve())
    await expect(
      deleteLeavingGroups({
        deleteAccount: () => Promise.reject(new ApiError(403, 'REAUTH_REQUIRED')),
        activeGroups: () => Promise.resolve(['g1']),
        leave,
      }),
    ).rejects.toBeInstanceOf(ApiError)
    expect(leave).not.toHaveBeenCalled()
  })

  it('ACC-07 : refus traduits', () => {
    expect(deletionFailureOf(new ApiError(401, 'INVALID_CREDENTIALS'))).toEqual({
      kind: 'invalid-password',
    })
    expect(deletionFailureOf(new ApiError(403, 'REAUTH_REQUIRED'))).toEqual({
      kind: 'reauth-required',
    })
    expect(deletionFailureOf(new ApiError(409, 'STALE_GROUP_STATE'))).toEqual({
      kind: 'unexpected',
    })
  })
})
