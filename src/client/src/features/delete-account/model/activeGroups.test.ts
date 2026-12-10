import { describe, expect, it } from 'vitest'
import { activeGroupIds } from './activeGroups'

const ME = '0193a1b2-0000-7000-8000-0000000000AA'
const OTHER = '0193a1b2-0000-7000-8000-0000000000BB'

describe('features/delete-account : groupes à quitter (ACC-07)', () => {
  it('ACC-07, GRP-06 : les groupes dont je suis encore membre, identifiant comparé sans la casse ; ni directes ni groupes quittés', () => {
    expect(
      activeGroupIds(
        [
          { id: 'g1', type: 'GROUP', members: [{ userId: ME.toLowerCase() }] },
          { id: 'd1', type: 'DIRECT', members: [{ userId: ME }] },
          { id: 'g2', type: 'GROUP', members: [{ userId: OTHER }] },
          { id: 'g3', type: 'GROUP', members: [{ userId: OTHER }, { userId: ME }] },
        ],
        ME,
      ),
    ).toEqual(['g1', 'g3'])
  })
})
