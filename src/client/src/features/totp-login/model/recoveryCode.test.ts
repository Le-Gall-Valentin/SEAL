import { describe, expect, it } from 'vitest'
import { formatRecoveryCode, isRecoveryCode } from './recoveryCode'

describe('features/totp-login : code de secours', () => {
  it('AUTH-43 : la saisie est mise en forme XXXX-XXXX-XXXX-XXXX, en majuscules, sans autre caractère', () => {
    expect(formatRecoveryCode('abcd efgh ijkl mnop')).toBe('ABCD-EFGH-IJKL-MNOP')
    expect(formatRecoveryCode('ABCD-EFGH-IJ')).toBe('ABCD-EFGH-IJ')
    expect(formatRecoveryCode('abcd-')).toBe('ABCD')
    expect(formatRecoveryCode('ab!cd#ef')).toBe('ABCD-EF')
    expect(formatRecoveryCode('ABCDEFGHIJKLMNOPQRST')).toBe('ABCD-EFGH-IJKL-MNOP')
  })

  it('AUTH-43 : seul un code complet en base32 part', () => {
    expect(isRecoveryCode('ABCD-EFGH-IJKL-MNOP')).toBe(true)
    expect(isRecoveryCode('ABCD-EFGH-IJKL-MNO')).toBe(false)
    expect(isRecoveryCode('ABCD-EFGH-IJKL-MNO1')).toBe(false)
  })
})
