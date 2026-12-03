import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { generateKeyring } from './keyring'
import { signReceipt, verifyReceipt } from './receipt'
import { generateRecoveryKey } from './recovery'

const USER_ID = '0192f7a1-ffff-7000-8000-000000000b0b'

describe('NR-04 : signature d’un accusé par l’IK du trousseau (ADR 0049)', () => {
  it('NR-04 : l’accusé signé porte le destinataire du trousseau et se vérifie avec son IK', async () => {
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const payloadHash = new Uint8Array(32).fill(7)

    const receipt = await signReceipt(keyring, {
      kind: 2,
      messageId: '01a1b34e-fa60-70d1-92d3-d4d5d6d7d8d9',
      conversationId: '0192f7a1-ffff-7000-8000-00000000c0c0',
      recipientCertSerial: 'EBESExQVFhcYGRobHB0eHw',
      payloadHash,
      at: 1_794_009_700_000,
    })

    expect(receipt.recipientId).toBe(USER_ID)
    expect(fromBase64Url(receipt.signature)).toHaveLength(64)
    expect(await verifyReceipt(receipt, keyring.identityPublicKey, payloadHash)).toBe(true)
    expect(
      await verifyReceipt(
        { ...receipt, at: receipt.at + 1 },
        keyring.identityPublicKey,
        payloadHash,
      ),
    ).toBe(false)
  })
})
