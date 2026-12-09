import { describe, expect, it } from 'vitest'
import { recoveryCodesText, secretLines } from './secretGroups'

describe('features/totp-setup : mise en forme', () => {
  it('AUTH-40 : la clé de 32 caractères tient en deux lignes de quatre groupes', () => {
    expect(secretLines('KQ7MX3PA2LVDR6WNT5HEY4JCZB2SGU7F')).toEqual([
      'KQ7M X3PA 2LVD R6WN',
      'T5HE Y4JC ZB2S GU7F',
    ])
  })

  it('AUTH-43 : le fichier des codes en porte un par ligne', () => {
    expect(recoveryCodesText(['AAAA-BBBB-CCCC-DDDD', 'EEEE-FFFF-GGGG-HHHH'])).toBe(
      'AAAA-BBBB-CCCC-DDDD\nEEEE-FFFF-GGGG-HHHH\n',
    )
  })
})
