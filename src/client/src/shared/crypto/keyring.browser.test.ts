import { describe, expect, it } from 'vitest'
import {
  addSubkey,
  generateKeyring,
  keepsKeyring,
  keyringSecrets,
  openVault,
  reopenVault,
  rewrapVault,
} from './keyring'
import { generateRecoveryKey } from './recovery'
import { VaultOpenError } from './vault'

const USER_ID = '0192f7a1-ffff-7000-8000-00000000a11c'

// KEY-40 : le client tourne dans Chromium, dont WebCrypto exporte et relit lui-même le PKCS#8 et le JWK du trousseau.
describe('KEY-40 : trousseau dans Chromium', () => {
  it('KEY-33, KEY-40 : un trousseau généré se rouvre par RK, signe, et aucune clé n’est extractable', async () => {
    const recoveryKey = generateRecoveryKey()
    const generated = await generateKeyring(USER_ID, recoveryKey, Date.now())
    const opened = await openVault(USER_ID, generated.vault, recoveryKey)
    const message = new TextEncoder().encode('SEAL')
    const signature = await crypto.subtle.sign(
      'Ed25519',
      keyringSecrets(opened).identityKey,
      message,
    )
    const publicKey = await crypto.subtle.importKey(
      'raw',
      generated.keyring.identityPublicKey,
      'Ed25519',
      false,
      ['verify'],
    )

    await expect(crypto.subtle.verify('Ed25519', publicKey, signature, message)).resolves.toBe(true)
    expect(opened.subkeys[0]?.publicKey).toEqual(generated.keyring.subkeys[0]?.publicKey)
    for (const keyring of [opened, generated.keyring]) {
      const secrets = keyringSecrets(keyring)
      for (const key of [secrets.identityKey, ...secrets.subkeyKeys, secrets.vdk]) {
        expect(key.extractable).toBe(false)
      }
    }
  })

  it('KEY-34, ADR 0036 : le coffre généré en version 7 s’ouvre par sa clé et lie la version 7 à son AAD', async () => {
    const recoveryKey = generateRecoveryKey()
    const generated = await generateKeyring(USER_ID, recoveryKey, Date.now(), 7)

    expect(generated.vault.vaultVersion).toBe(7)
    const opened = await openVault(USER_ID, generated.vault, recoveryKey)
    expect(opened.identityPublicKey).toEqual(generated.keyring.identityPublicKey)
    await expect(
      openVault(USER_ID, { ...generated.vault, vaultVersion: 6 }, recoveryKey),
    ).rejects.toBeInstanceOf(VaultOpenError)
  })

  it('KEY-34 : une version de coffre non entière ou inférieure à 1 est refusée avant toute génération', async () => {
    for (const version of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
      await expect(
        generateKeyring(USER_ID, generateRecoveryKey(), Date.now(), version),
      ).rejects.toThrow(TypeError)
    }
  })
})

describe('KEY-35, PROTOCOL.md 5.7 : coffre protégé par une nouvelle clé de récupération', () => {
  it('KEY-35 : la nouvelle RK ouvre la version suivante, l’ancienne plus ; identité et sous-clés gardées', async () => {
    const oldKey = generateRecoveryKey()
    const newKey = generateRecoveryKey()
    const generated = await generateKeyring(USER_ID, oldKey, Date.now())

    const rewrapped = await rewrapVault(generated.keyring, generated.vault, newKey)

    expect(rewrapped.vault.vaultVersion).toBe(2)
    await expect(openVault(USER_ID, rewrapped.vault, oldKey)).rejects.toMatchObject({
      reason: 'key',
    })
    const opened = await openVault(USER_ID, rewrapped.vault, newKey)
    expect(opened.identityPublicKey).toEqual(generated.keyring.identityPublicKey)
    expect(opened.subkeys).toEqual(generated.keyring.subkeys)
    expect(rewrapped.keyring.identityPublicKey).toEqual(generated.keyring.identityPublicKey)
  })

  it('KEY-35 : nouvelle VDK, sel et nonces neufs ; l’ancienne VDK ne lit plus le coffre, la nouvelle oui', async () => {
    const generated = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())

    const rewrapped = await rewrapVault(generated.keyring, generated.vault, generateRecoveryKey())

    expect(rewrapped.vault.salt).not.toEqual(generated.vault.salt)
    expect(rewrapped.vault.nonceK).not.toEqual(generated.vault.nonceK)
    expect(rewrapped.vault.wrappedVdk).not.toEqual(generated.vault.wrappedVdk)
    expect(rewrapped.vault.nonceB).not.toEqual(generated.vault.nonceB)
    await expect(reopenVault(generated.keyring, rewrapped.vault)).rejects.toMatchObject({
      reason: 'blob',
    })
    await expect(reopenVault(rewrapped.keyring, rewrapped.vault)).resolves.toMatchObject({
      userId: USER_ID,
    })
    // La rotation suivante (KEY-32) part du trousseau à la nouvelle VDK.
    const grown = await addSubkey(rewrapped.keyring, rewrapped.vault, Date.now())
    expect(grown.vault.vaultVersion).toBe(3)
  })

  it('KEY-40 : aucune clé du trousseau rechiffré n’est extractable', async () => {
    const generated = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())

    const { keyring } = await rewrapVault(generated.keyring, generated.vault, generateRecoveryKey())

    const secrets = keyringSecrets(keyring)
    for (const key of [secrets.identityKey, ...secrets.subkeyKeys, secrets.vdk]) {
      expect(key.extractable).toBe(false)
    }
  })

  it('PROTOCOL.md 5.5, échec fermé : un coffre servi qui perdrait une sous-clé de l’appareil est refusé', async () => {
    const generated = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const grown = await addSubkey(generated.keyring, generated.vault, Date.now())

    await expect(
      rewrapVault(grown.keyring, generated.vault, generateRecoveryKey()),
    ).rejects.toBeInstanceOf(VaultOpenError)
  })
})

describe('PROTOCOL.md 5.3, ADR 0054 (décision 16) : trousseau qui peut remplacer celui de l’appareil', () => {
  it('ADR 0054 (décision 16) : même IK et toutes les sous-clés ; une sous-clé perdue ou une autre IK le refusent', async () => {
    const generated = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const grown = await addSubkey(generated.keyring, generated.vault, Date.now())
    const other = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())

    expect(keepsKeyring(generated.keyring, grown.keyring)).toBe(true)
    expect(keepsKeyring(grown.keyring, grown.keyring)).toBe(true)
    expect(keepsKeyring(grown.keyring, generated.keyring)).toBe(false)
    expect(keepsKeyring(generated.keyring, other.keyring)).toBe(false)
  })
})
