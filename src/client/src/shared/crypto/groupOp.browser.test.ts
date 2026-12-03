import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { encodeGroupOp, signGroupOp } from './groupOp'
import { generateKeyring } from './keyring'
import { verifyEd25519 } from './ed25519'
import { generateRecoveryKey } from './recovery'

const USER_ID = '0192f7a1-ffff-7000-8000-00000000a11c'
const OTHER = '0192f7a1-ffff-7000-8000-000000000b0b'

describe('GRP-10 : signature d’une opération de groupe par l’IK du trousseau (ADR 0051)', () => {
  it('GRP-10 : l’opération signée porte l’acteur du trousseau et se vérifie avec son IK', async () => {
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())

    const op = await signGroupOp(keyring, {
      conversationId: '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9',
      seq: 1,
      prevHash: new Uint8Array(32),
      actorCertSerial: 'EBESExQVFhcYGRobHB0eHw',
      type: 1,
      targets: [OTHER, USER_ID],
      name: 'Ski',
      at: 1_794_009_700_000,
    })

    expect(op.actorId).toBe(USER_ID)
    expect(fromBase64Url(op.signature)).toHaveLength(64)
    const encoded = encodeGroupOp({
      ...op,
      prevHash: fromBase64Url(op.prevHash),
      actorCertSerial: fromBase64Url(op.actorCertSerial),
    })
    expect(
      await verifyEd25519(keyring.identityPublicKey, encoded, fromBase64Url(op.signature)),
    ).toBe(true)
  })
})
