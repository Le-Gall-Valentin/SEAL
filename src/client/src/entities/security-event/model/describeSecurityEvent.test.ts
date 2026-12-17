import { describe, expect, it } from 'vitest'
import type { SecurityEvent, SecurityEventType } from '../api/ISecurityEventsApi'
import { describeSecurityEvent } from './describeSecurityEvent'

function event(type: SecurityEventType, detail: string | null = null): SecurityEvent {
  return {
    id: '0193a1b2-0000-7000-8000-000000000001',
    type,
    occurredAt: new Date('2026-12-17T19:05:00Z'),
    ipPrefix: null,
    browser: null,
    os: null,
    detail,
  }
}

describe('entities/security-event : libellé et pictogramme (ACC-08, ADR 0058)', () => {
  it('ACC-08 : une connexion par mot de passe, ou avec un fournisseur', () => {
    expect(describeSecurityEvent(event('LOGIN_SUCCEEDED', 'password'))).toEqual({
      message: 'login',
      provider: null,
      count: null,
      icon: 'entry',
      danger: false,
    })
    expect(describeSecurityEvent(event('LOGIN_SUCCEEDED', 'google'))).toMatchObject({
      message: 'loginWith',
      provider: 'google',
    })
  })

  it('ACC-08 : un refus dit sa cause, en rouge', () => {
    expect(describeSecurityEvent(event('LOGIN_FAILED', 'password'))).toEqual({
      message: 'loginRefusedPassword',
      provider: null,
      count: null,
      icon: 'refusal',
      danger: true,
    })
    expect(describeSecurityEvent(event('LOGIN_FAILED', 'totp')).message).toBe('loginRefusedCode')
    expect(describeSecurityEvent(event('LOGIN_FAILED', 'github'))).toMatchObject({
      message: 'loginRefusedWith',
      provider: 'github',
    })
    expect(describeSecurityEvent(event('LOGIN_FAILED', 'oauth')).message).toBe('loginRefused')
    expect(describeSecurityEvent(event('RATE_LIMIT_EXCEEDED'))).toMatchObject({
      message: 'rateLimited',
      icon: 'refusal',
      danger: true,
    })
  })

  it('ACC-08 : sessions révoquées, au singulier ou au pluriel', () => {
    expect(describeSecurityEvent(event('SESSION_REVOKED', '1')).message).toBe('sessionRevoked')
    expect(describeSecurityEvent(event('SESSION_REVOKED', '3'))).toMatchObject({
      message: 'sessionsRevoked',
      count: 3,
    })
    expect(describeSecurityEvent(event('SESSION_REVOKED', 'x')).message).toBe('sessionRevoked')
  })

  it('ACC-08 : compte lié ou délié, nommé par son fournisseur', () => {
    expect(describeSecurityEvent(event('OAUTH_LINKED', 'github'))).toMatchObject({
      message: 'oauthLinked',
      provider: 'github',
      icon: 'lock',
    })
    expect(describeSecurityEvent(event('OAUTH_UNLINKED', 'microsoft'))).toMatchObject({
      message: 'oauthUnlinked',
      provider: 'microsoft',
    })
    expect(describeSecurityEvent(event('OAUTH_LINKED', 'inconnu'))).toMatchObject({
      message: 'oauthLinkedUnknown',
      provider: null,
    })
  })

  it('ACC-08 : chaque type a son pictogramme, et seuls les refus sont en rouge', () => {
    const icons = Object.fromEntries(
      (
        [
          'ACCOUNT_REGISTERED',
          'LOGOUT',
          'PASSWORD_CHANGED',
          'PASSWORD_RESET',
          'EMAIL_CHANGED',
          'TOTP_ENABLED',
          'TOTP_DISABLED',
          'RECOVERY_CODES_REGENERATED',
          'IDENTITY_KEY_PUBLISHED',
          'IDENTITY_KEY_RESET',
          'RECOVERY_KEY_REGENERATED',
        ] as const
      ).map((type) => {
        const description = describeSecurityEvent(event(type))
        expect(description.danger).toBe(false)
        return [type, `${description.message}/${description.icon}`]
      }),
    )
    expect(icons).toEqual({
      ACCOUNT_REGISTERED: 'registered/entry',
      LOGOUT: 'logout/entry',
      PASSWORD_CHANGED: 'passwordChanged/lock',
      PASSWORD_RESET: 'passwordReset/lock',
      EMAIL_CHANGED: 'emailChanged/lock',
      TOTP_ENABLED: 'totpEnabled/shield',
      TOTP_DISABLED: 'totpDisabled/shield',
      RECOVERY_CODES_REGENERATED: 'recoveryCodesRegenerated/shield',
      IDENTITY_KEY_PUBLISHED: 'identityKeyPublished/key',
      IDENTITY_KEY_RESET: 'identityKeyReset/key',
      RECOVERY_KEY_REGENERATED: 'recoveryKeyRegenerated/key',
    })
  })
})
