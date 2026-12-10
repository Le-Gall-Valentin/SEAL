import { describe, expect, it } from 'vitest'
import { recoveryCodesLabel } from './recoveryCodesLabel'

describe('pages/settings : pastille des codes de secours', () => {
  it.each([
    [0, 'totpCodesNone'],
    [1, 'totpCodesOne'],
    [2, 'totpCodesMany'],
    [10, 'totpCodesMany'],
  ])('AUTH-43, ADR 0055 (décision 14) : %i code(s) donne %s', (left, key) => {
    expect(recoveryCodesLabel(left)).toBe(key)
  })
})
