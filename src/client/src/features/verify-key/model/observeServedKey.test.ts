import { describe, expect, it, vi } from 'vitest'
import type { ContactRegistry } from '@/entities/contact'
import {
  type ChosenSubkey,
  type KeyStore,
  type ServedUserKeys,
  SubkeyUnavailableError,
} from '@/shared/crypto'
import { observeKeyChange } from './observeServedKey'

const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const SERVED = { certificate: {}, subkeys: [] } as unknown as ServedUserKeys
const CHOSEN: ChosenSubkey = {
  recipientId: BOB,
  certSerial: new Uint8Array(16).fill(1),
  ikPublic: new Uint8Array(32).fill(2),
  notBefore: 0,
  ekId: new Uint8Array(16),
  ekPublic: new Uint8Array(32),
}

function registry() {
  const observe = vi.fn<ContactRegistry['observe']>(() => Promise.resolve('changed'))
  return {
    observe,
    contacts: {
      load: () => Promise.resolve(undefined),
      observe,
      compare: () => Promise.resolve('known'),
      compareHistoric: () => Promise.resolve('known'),
      accept: () => Promise.resolve(false),
      markVerified: () => Promise.resolve(false),
      sendBlocked: () => Promise.resolve(false),
    } satisfies ContactRegistry,
  }
}

describe('features/verify-key : clé servie d’un contact, inscrite au registre (KEY-51, ADR 0054 décision 13)', () => {
  it('KEY-51 : la clé relue et vérifiée est inscrite au registre, pour que l’alerte précède l’envoi', async () => {
    const { observe, contacts } = registry()

    await observeKeyChange(
      {
        store: {} as KeyStore,
        contacts,
        userKeys: () => Promise.resolve(SERVED),
        choose: () => Promise.resolve(CHOSEN),
        now: () => 0,
      },
      BOB,
    )

    expect(observe).toHaveBeenCalledExactlyOnceWith(BOB, {
      certSerial: CHOSEN.certSerial,
      ikPublic: CHOSEN.ikPublic,
      notBefore: CHOSEN.notBefore,
    })
  })

  it.each([
    ['sans clés servies', () => Promise.resolve(undefined), () => Promise.resolve(CHOSEN)],
    [
      'sans sous-clé vérifiable',
      () => Promise.resolve(SERVED),
      () => Promise.reject(new SubkeyUnavailableError('none')),
    ],
  ])('KEY-51 : %s, le registre n’est pas touché', async (_cas, userKeys, choose) => {
    const { observe, contacts } = registry()

    await observeKeyChange({ store: {} as KeyStore, contacts, userKeys, choose, now: () => 0 }, BOB)

    expect(observe).not.toHaveBeenCalled()
  })
})
