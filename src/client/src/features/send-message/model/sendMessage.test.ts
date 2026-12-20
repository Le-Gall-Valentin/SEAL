import { describe, expect, it, vi } from 'vitest'
import type { ContactRegistry } from '@/entities/contact'
import {
  type ChosenSubkey,
  type EnvelopeWire,
  type KeyStore,
  type MessageDraft,
  type ServedUserKeys,
  SubkeyUnavailableError,
} from '@/shared/crypto'
import { ApiError, NetworkError } from '@/shared/lib'
import { createSeqReservations } from './seqReservations'
import { type SendDeps, type SendTarget, sendMessage } from './sendMessage'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const NOW = 1_764_400_000_000
const OWN_IK = new Uint8Array(32).fill(1)
const ACK = { messageId: 'm', serverSeq: 7, serverReceivedAt: NOW }

const TARGET: SendTarget = {
  id: CONV,
  type: 'DIRECT',
  memberIds: [ME, BOB],
  lastSenderSeq: 4,
  groupSeq: 0,
}

function served(ik: number): ServedUserKeys {
  return {
    certificate: {
      serial: 'S',
      issuerKeyId: 'I',
      subjectId: 'x',
      username: 'x',
      ikPublic: Buffer.from(new Uint8Array(32).fill(ik)).toString('base64url'),
      notBefore: 0,
      notAfter: 1,
      usage: 1,
      signature: 'G',
    },
    subkeys: [],
  }
}

const CERT_NOT_BEFORE = 1_764_300_000_000

function chosen(recipientId: string): ChosenSubkey {
  return {
    recipientId,
    certSerial: new Uint8Array(16),
    ikPublic: new Uint8Array(32).fill(recipientId === ME ? 1 : 2),
    notBefore: CERT_NOT_BEFORE,
    ekId: new Uint8Array(16),
    ekPublic: new Uint8Array(32),
  }
}

function setup(overrides: Partial<SendDeps> = {}, reserved = 0) {
  // La vraie règle (ADR 0063), amorcée au numéro `reserved` ; seuls les numéros mis de côté sont relevés.
  const rule = createSeqReservations()
  if (reserved > 0) {
    rule.reserve({ ...TARGET, lastSenderSeq: reserved - 1 }, '')
  }
  const drafts: MessageDraft[] = []
  const transmitted: number[] = []
  const released: number[] = []
  const observe = vi.fn<ContactRegistry['observe']>(() => Promise.resolve('known'))
  const sendBlocked = vi.fn<ContactRegistry['sendBlocked']>(() => Promise.resolve(false))
  const identityReplaced = vi.fn()
  const contacts: ContactRegistry = {
    load: () => Promise.resolve(undefined),
    observe,
    compare: () => Promise.resolve('known'),
    compareHistoric: () => Promise.resolve('known'),
    accept: () => Promise.resolve(false),
    markVerified: () => Promise.resolve(false),
    sendBlocked,
  }
  const deps: SendDeps = {
    store: {} as KeyStore,
    keyring: { userId: ME, identityPublicKey: OWN_IK, subkeys: [], createdAt: 0 },
    now: () => NOW,
    ownSerial: () => Promise.resolve('EBESExQVFhcYGRobHB0eHw'),
    userKeys: (userId) => Promise.resolve(served(userId === ME ? 1 : 2)),
    contacts,
    readTarget: () => Promise.resolve({ ...TARGET, lastSenderSeq: 9 }),
    seqs: {
      reserve: (target, body) => rule.reserve(target, body),
      release: (target, senderSeq, body) => {
        released.push(senderSeq)
        rule.release(target, senderSeq, body)
      },
    },
    transmit: (_envelope, senderSeq) => {
      transmitted.push(senderSeq)
      return Promise.resolve(ACK)
    },
    identityReplaced,
    isFriend: () => Promise.resolve(true),
    choose: (_store, _served, recipientId) => Promise.resolve(chosen(recipientId)),
    seal: (_keyring, draft) => {
      drafts.push(draft)
      const envelope: EnvelopeWire = {
        v: 1,
        suite: 'SEAL1-X25519-A256GCM-ED25519',
        messageId: 'm',
        conversationId: draft.conversationId,
        senderId: ME,
        senderCertSerial: draft.senderCertSerial,
        nonce: '',
        ciphertext: '',
        wraps: [],
      }
      return Promise.resolve(envelope)
    },
    ...overrides,
  }
  return { deps, drafts, transmitted, released, observe, sendBlocked, identityReplaced }
}

describe('features/send-message : envoi d’un message (CDC 7.5)', () => {
  it('7.5 : destinataires de la vue, émetteur compris, senderSeq suivant, groupSeq 0, puis msg.send', async () => {
    const { deps, drafts, transmitted } = setup()

    const result = await sendMessage(deps, TARGET, 'bonjour')

    expect(result).toEqual({ ok: true, senderSeq: 5, ...ACK })
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({
      conversationId: CONV,
      conversationType: 1,
      senderCertSerial: 'EBESExQVFhcYGRobHB0eHw',
      sentAt: NOW,
      senderSeq: 5,
      groupSeq: 0,
      body: 'bonjour',
    })
    expect(drafts[0]?.recipients.map((recipient) => recipient.recipientId)).toEqual([ME, BOB])
    expect(transmitted).toEqual([5])
  })

  it('GRP-12 : en groupe, l’envoi encapsule pour les membres du journal et signe son groupSeq', async () => {
    const { deps, drafts } = setup()

    await sendMessage(deps, { ...TARGET, type: 'GROUP', groupSeq: 3 }, 'bonjour')

    expect(drafts[0]).toMatchObject({ conversationType: 2, groupSeq: 3 })
    expect(drafts[0]?.recipients.map((recipient) => recipient.recipientId)).toEqual([ME, BOB])
  })

  it('GRP-13 : rien ne part d’un groupe dont le journal n’est pas vérifié (groupSeq 0)', async () => {
    const { deps, drafts, transmitted } = setup()

    const result = await sendMessage(deps, { ...TARGET, type: 'GROUP', groupSeq: 0 }, 'bonjour')

    expect(result).toEqual({ ok: false, reason: 'refused', code: 'GROUP_UNVERIFIED' })
    expect(drafts).toHaveLength(0)
    expect(transmitted).toHaveLength(0)
  })

  it('ADR 0046 décision 3 : senderSeq dépasse aussi le dernier réservé par cet appareil', async () => {
    const { deps, transmitted } = setup({}, 12)

    await sendMessage(deps, TARGET, 'x')

    expect(transmitted).toEqual([13])
  })

  it('7.5 étape 3, A06 : deux envois simultanés réservent chacun leur senderSeq', async () => {
    const { deps, transmitted } = setup()

    await Promise.all([sendMessage(deps, TARGET, 'un'), sendMessage(deps, TARGET, 'deux')])

    expect([...transmitted].sort()).toEqual([5, 6])
  })

  it.each([
    ['la lecture des clés', { userKeys: () => Promise.reject(new NetworkError()) }],
    [
      'la relecture de la vue',
      {
        transmit: () => Promise.reject(new ApiError(409, 'RECIPIENTS_MISMATCH')),
        readTarget: () => Promise.reject(new NetworkError()),
      },
    ],
  ])(
    'TRN-15 : une coupure pendant %s rend network, comme pendant msg.send',
    async (_cas, overrides) => {
      const { deps } = setup(overrides)

      await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
        ok: false,
        reason: 'network',
      })
    },
  )

  it('MSG-27, A08 : un accusé pour un autre messageId est refusé', async () => {
    const { deps } = setup({ transmit: () => Promise.resolve({ ...ACK, messageId: 'autre' }) })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'refused',
      code: 'ACK_MISMATCH',
    })
  })

  it('7.5 étape 2 : une sous-clé manquante annule l’envoi, « clé indisponible »', async () => {
    const { deps, transmitted } = setup({
      choose: (_store, _served, recipientId) =>
        recipientId === BOB
          ? Promise.reject(new SubkeyUnavailableError('none'))
          : Promise.resolve(chosen(recipientId)),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'key_unavailable',
    })
    expect(transmitted).toEqual([])
  })

  it('7.5 étape 2 : un ami sans clé servie annule l’envoi, « clé indisponible »', async () => {
    const { deps } = setup({
      userKeys: (userId) => Promise.resolve(userId === BOB ? undefined : served(1)),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toMatchObject({
      reason: 'key_unavailable',
    })
  })

  it('ADR 0061 (décision 4), CNV-02 : en directe, sans clé servie ni amitié, l’envoi rend not_friends', async () => {
    const { deps, transmitted } = setup({
      userKeys: (userId) => Promise.resolve(userId === BOB ? undefined : served(1)),
      isFriend: (userId) => Promise.resolve(userId !== BOB),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'not_friends',
    })
    expect(transmitted).toEqual([])
  })

  it('A10, ADR 0061 (décision 4) : la liste d’amis en panne laisse « clé indisponible », sans lever', async () => {
    const { deps, transmitted } = setup({
      userKeys: (userId) => Promise.resolve(userId === BOB ? undefined : served(1)),
      isFriend: () => Promise.reject(new Error('503')),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'key_unavailable',
    })
    expect(transmitted).toEqual([])
  })

  it('ADR 0061 (décision 4), GRP-04 : en groupe, un membre sans clé reste « clé indisponible », amitié ou non', async () => {
    const { deps } = setup({
      userKeys: (userId) => Promise.resolve(userId === BOB ? undefined : served(1)),
      isFriend: () => Promise.resolve(false),
    })

    await expect(
      sendMessage(deps, { ...TARGET, type: 'GROUP', groupSeq: 3 }, 'x'),
    ).resolves.toMatchObject({ reason: 'key_unavailable' })
  })

  it('KEY-50, KEY-51 : chaque contact passe par le registre ; un contact vérifié dont la clé a changé bloque l’envoi', async () => {
    const { deps, observe, sendBlocked, transmitted } = setup()
    sendBlocked.mockResolvedValue(true)

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'key_change_unaccepted',
      userId: BOB,
    })
    expect(observe).toHaveBeenCalledExactlyOnceWith(BOB, {
      certSerial: new Uint8Array(16),
      ikPublic: new Uint8Array(32).fill(2),
      notBefore: CERT_NOT_BEFORE,
    })
    expect(transmitted).toEqual([])
  })

  it('KEY-34 : un certificat servi pour soi d’une autre IK signale l’identité remplacée, sans rien envoyer', async () => {
    const { deps, transmitted, identityReplaced } = setup({
      userKeys: () => Promise.resolve(served(9)),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'identity_replaced',
    })
    expect(identityReplaced).toHaveBeenCalledOnce()
    expect(transmitted).toEqual([])
  })

  it.each(['DUPLICATE_MESSAGE', 'RECIPIENTS_MISMATCH', 'KEY_NOT_FOUND'] as const)(
    'ADR 0047 point 3 : %s → vue relue, nouveau scellement, une seule reprise',
    async (code) => {
      let calls = 0
      const { deps, drafts, transmitted } = setup({
        transmit: (_envelope, senderSeq) => {
          transmitted.push(senderSeq)
          calls += 1
          return calls === 1 ? Promise.reject(new ApiError(409, code)) : Promise.resolve(ACK)
        },
      })

      await expect(sendMessage(deps, TARGET, 'x')).resolves.toMatchObject({
        ok: true,
        senderSeq: 10,
      })
      expect(transmitted).toEqual([5, 10])
      expect(drafts).toHaveLength(2)
    },
  )

  it('A10, ADR 0048 décision 16 : une vue relue en erreur (conversation disparue) rend refused, avec son code', async () => {
    const { deps } = setup({
      transmit: () => Promise.reject(new ApiError(409, 'RECIPIENTS_MISMATCH')),
      readTarget: () => Promise.reject(new ApiError(404, 'NOT_FOUND')),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'refused',
      code: 'NOT_FOUND',
    })
  })

  it('7.5, GRP-12, ADR 0053 décision 8 : en groupe, un journal relu inchangé ne refait pas le même envoi après RECIPIENTS_MISMATCH', async () => {
    const group = { ...TARGET, type: 'GROUP' as const, groupSeq: 3 }
    const { deps, transmitted } = setup({
      transmit: (_envelope, senderSeq) => {
        transmitted.push(senderSeq)
        return Promise.reject(new ApiError(409, 'RECIPIENTS_MISMATCH'))
      },
      readTarget: () => Promise.resolve(group),
    })

    await expect(sendMessage(deps, group, 'x')).resolves.toEqual({
      ok: false,
      reason: 'refused',
      code: 'RECIPIENTS_MISMATCH',
    })
    expect(transmitted).toHaveLength(1)
  })

  it('ADR 0047 point 3 : le second refus remonte', async () => {
    const { deps, transmitted } = setup({
      transmit: (_envelope, senderSeq) => {
        transmitted.push(senderSeq)
        return Promise.reject(new ApiError(409, 'RECIPIENTS_MISMATCH'))
      },
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'refused',
      code: 'RECIPIENTS_MISMATCH',
    })
    expect(transmitted).toHaveLength(2)
  })

  it('MSG-26 : RATE_LIMITED remonte avec retryAfter, sans reprise', async () => {
    const { deps, transmitted } = setup({
      transmit: () => {
        transmitted.push(0)
        return Promise.reject(new ApiError(0, 'RATE_LIMITED', { retryAfterSeconds: 3 }))
      },
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'rate_limited',
      retryAfterSeconds: 3,
    })
    expect(transmitted).toHaveLength(1)
  })

  it('MSG-26, ADR 0063 décision 1 : un envoi refusé par la limite met son senderSeq de côté, que le renvoi du même texte reprend', async () => {
    let calls = 0
    const { deps, transmitted, released } = setup({
      transmit: (_envelope, senderSeq) => {
        transmitted.push(senderSeq)
        calls += 1
        return calls === 1
          ? Promise.reject(new ApiError(0, 'RATE_LIMITED', { retryAfterSeconds: 3 }))
          : Promise.resolve(ACK)
      },
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toMatchObject({ reason: 'rate_limited' })
    await expect(sendMessage(deps, TARGET, 'x')).resolves.toMatchObject({ ok: true, senderSeq: 5 })

    expect(transmitted).toEqual([5, 5])
    expect(released).toEqual([5])
  })

  it('ADR 0063 décision 1, CDC 3 : après un refus, un autre texte prend le senderSeq suivant, jamais celui du refusé', async () => {
    let calls = 0
    const { deps, transmitted } = setup({
      transmit: (_envelope, senderSeq) => {
        transmitted.push(senderSeq)
        calls += 1
        return calls === 1
          ? Promise.reject(new ApiError(0, 'RATE_LIMITED', { retryAfterSeconds: 3 }))
          : Promise.resolve(ACK)
      },
    })

    await sendMessage(deps, TARGET, 'rendez-vous à 14 h')
    await expect(sendMessage(deps, TARGET, 'rendez-vous à 15 h, pas 14 h')).resolves.toMatchObject({
      ok: true,
      senderSeq: 6,
    })

    expect(transmitted).toEqual([5, 6])
  })

  it('ADR 0063 décision 3 : DUPLICATE_MESSAGE ne met pas le senderSeq de côté', async () => {
    const { deps, released } = setup({
      transmit: () => Promise.reject(new ApiError(409, 'DUPLICATE_MESSAGE')),
    })

    await sendMessage(deps, TARGET, 'x')

    expect(released).toEqual([])
  })

  it('ADR 0063 décisions 3 et 4, TRN-15 : un accusé perdu après stockage, puis la reprise du même texte sur une vue périmée, arrive au senderSeq suivant', async () => {
    // Serveur honnête : il refuse tout senderSeq déjà stocké (ADR 0046, décision 3) ; le premier accusé se perd.
    const stored: number[] = []
    const { deps } = setup({
      readTarget: () => Promise.resolve(TARGET),
      transmit: (_envelope, senderSeq) => {
        if (senderSeq <= Math.max(0, ...stored)) {
          return Promise.reject(new ApiError(409, 'DUPLICATE_MESSAGE'))
        }
        stored.push(senderSeq)
        return stored.length === 1 ? Promise.reject(new NetworkError()) : Promise.resolve(ACK)
      },
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({ ok: false, reason: 'network' })
    await expect(sendMessage(deps, TARGET, 'x')).resolves.toMatchObject({ ok: true, senderSeq: 6 })

    expect(stored).toEqual([5, 6])
  })

  it('ADR 0047 point 3, 7.5 étape 3 : la reprise après RECIPIENTS_MISMATCH ne saute aucun senderSeq', async () => {
    let calls = 0
    const { deps, transmitted } = setup({
      readTarget: () => Promise.resolve(TARGET),
      transmit: (_envelope, senderSeq) => {
        transmitted.push(senderSeq)
        calls += 1
        return calls === 1
          ? Promise.reject(new ApiError(409, 'RECIPIENTS_MISMATCH'))
          : Promise.resolve(ACK)
      },
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toMatchObject({ ok: true, senderSeq: 5 })
    expect(transmitted).toEqual([5, 5])
  })

  it.each<[string, Error]>([
    ['CNV-02 : NOT_FRIENDS', new ApiError(403, 'NOT_FRIENDS')],
    ['KEY-34 : CERTIFICATE_REVOKED', new ApiError(403, 'CERTIFICATE_REVOKED')],
    ['un refus définitif', new ApiError(400, 'VALIDATION_FAILED')],
    ['TRN-15 : une coupure', new NetworkError()],
    ['A10 : une erreur inattendue', new Error('accusé illisible')],
  ])(
    'ADR 0063 décisions 1 et 4 : %s pendant msg.send met le senderSeq de côté',
    async (_cas, error) => {
      const { deps, released } = setup({ transmit: () => Promise.reject(error) })

      await sendMessage(deps, TARGET, 'x').catch(() => undefined)

      expect(released).toEqual([5])
    },
  )

  it('A10, ADR 0063 : un scellement qui échoue met le senderSeq de côté, sans rien envoyer', async () => {
    const { deps, transmitted, released } = setup({
      seal: () => Promise.reject(new Error('scellement impossible')),
    })

    await expect(sendMessage(deps, TARGET, 'x')).rejects.toThrow('scellement impossible')
    expect(transmitted).toEqual([])
    expect(released).toEqual([5])
  })

  it('MSG-27, A08 : après un accusé pour un autre messageId, le senderSeq reste pris', async () => {
    const { deps, released } = setup({
      transmit: () => Promise.resolve({ ...ACK, messageId: 'autre' }),
    })

    await sendMessage(deps, TARGET, 'x')

    expect(released).toEqual([])
  })

  it('7.5 : un envoi accusé garde son senderSeq', async () => {
    const { deps, released } = setup()

    await sendMessage(deps, TARGET, 'x')

    expect(released).toEqual([])
  })

  it.each<[string, Error, unknown]>([
    [
      'CNV-02 : NOT_FRIENDS',
      new ApiError(403, 'NOT_FRIENDS'),
      { ok: false, reason: 'not_friends' },
    ],
    ['TRN-15 : coupure', new NetworkError(), { ok: false, reason: 'network' }],
  ])('%s remonte tel quel', async (_cas, error, expected) => {
    const { deps } = setup({ transmit: () => Promise.reject(error) })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual(expected)
  })

  it('KEY-34, ADR 0047 point 6 : CERTIFICATE_REVOKED signale l’identité remplacée', async () => {
    const { deps, identityReplaced } = setup({
      transmit: () => Promise.reject(new ApiError(403, 'CERTIFICATE_REVOKED')),
    })

    await expect(sendMessage(deps, TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'identity_replaced',
    })
    expect(identityReplaced).toHaveBeenCalledOnce()
  })
})
