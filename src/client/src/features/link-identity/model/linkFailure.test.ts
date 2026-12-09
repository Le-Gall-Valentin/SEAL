import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/lib'
import { linkFailureOf } from './linkFailure'

describe('features/link-identity : refus', () => {
  it('ACC-04 : chaque code du CDC a son refus ; tout autre est inattendu', () => {
    expect(linkFailureOf(new ApiError(409, 'LAST_LOGIN_METHOD'))).toEqual({ kind: 'last-method' })
    expect(linkFailureOf(new ApiError(409, 'OAUTH_ALREADY_LINKED'))).toEqual({
      kind: 'already-linked',
    })
    expect(linkFailureOf(new ApiError(403, 'REAUTH_REQUIRED'))).toEqual({ kind: 'reauth-required' })
    expect(linkFailureOf(new ApiError(404, 'NOT_FOUND'))).toEqual({ kind: 'gone' })
    expect(linkFailureOf(new ApiError(409, 'STALE_GROUP_STATE'))).toEqual({ kind: 'unexpected' })
  })
})
