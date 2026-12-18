import { describe, expect, it, vi } from 'vitest'
import type { GroupState } from './groupChain'
import type { ContactRegistry } from '@/entities/contact/@x/message'
import type { Keyring, KeyStore, OpenedMessage } from '@/shared/crypto'
import type { RecordedCertificate, StoredEnvelope } from '../api/IMessagesApi'
import { type OpenDeps, openEntry, pendingView, present } from './verifyIncoming'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CAROL = '0192f7a1-0000-7000-8000-0000000000c1'
const SERIAL = 'EBESExQVFhcYGRobHB0eHw'
const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const RECEIVED = 1_764_400_000_000
const CERT: RecordedCertificate = {
  serial: SERIAL,
  issuerKeyId: 'If4x36FUomE',
  subjectId: BOB,
  username: 'bob',
  ikPublic: 'A'.repeat(43),
  notBefore: 1_764_300_000_000,
  notAfter: RECEIVED * 2,
  usage: 1,
  signature: 'A'.repeat(86),
  revokedAt: null,
}

function item(
  serverSeq: number,
  messageId = `0193a1b2-0000-7000-8000-00000000000${String(serverSeq)}`,
): StoredEnvelope {
  return {
    serverSeq,
    serverReceivedAt: RECEIVED,
    envelope: { messageId, senderCertSerial: SERIAL },
  }
}

function verified(
  senderSeq: number,
  overrides: {
    senderId?: string
    sentAt?: number
    recipientIds?: string[]
    conversationId?: string
    groupSeq?: number
  } = {},
): Extract<OpenedMessage, { readonly status: 'verified' | 'recipients_mismatch' }> {
  return {
    status: 'verified',
    message: {
      v: 1,
      suite: 'SEAL1-X25519-A256GCM-ED25519',
      messageId: 'm',
      conversationId: overrides.conversationId ?? CONV,
      senderId: overrides.senderId ?? BOB,
      senderCertSerial: new Uint8Array(16).fill(1),
      conversationType: 2,
      sentAt: overrides.sentAt ?? RECEIVED,
      senderSeq,
      groupSeq: overrides.groupSeq ?? 0,
      salt: new Uint8Array(16),
      recipientIds: overrides.recipientIds ?? [ME, BOB],
      contentType: 'text/plain',
      body: `bonjour ${String(senderSeq)}`,
      senderIkPublic: new Uint8Array(32).fill(7),
      signedPayload: new Uint8Array(1),
      signature: new Uint8Array(64),
      payloadHash: new Uint8Array(32),
    },
  }
}

function deps(
  opened: OpenedMessage | ((envelope: unknown) => OpenedMessage),
  overrides: Partial<OpenDeps> = {},
): OpenDeps & {
  readonly contexts: unknown[]
  readonly observe: ReturnType<typeof observer>
  readonly compare: ReturnType<typeof observer>
} {
  const contexts: unknown[] = []
  const observe = observer()
  const compare = observer()
  const contacts: ContactRegistry = {
    load: () => Promise.resolve(undefined),
    observe,
    compare,
    compareHistoric: () => Promise.resolve('known'),
    accept: () => Promise.resolve(false),
    markVerified: () => Promise.resolve(false),
    sendBlocked: () => Promise.resolve(false),
  }
  return {
    contexts,
    observe,
    compare,
    store: {} as KeyStore,
    keyring: { userId: ME, identityPublicKey: new Uint8Array(32).fill(7) } as Keyring,
    contacts,
    certificate: () => Promise.resolve(CERT),
    timestamp: () => Promise.resolve(true),
    revocation: () => Promise.resolve(null),
    open: (_store, _keyring, envelope, context) => {
      contexts.push(context)
      return Promise.resolve(typeof opened === 'function' ? opened(envelope) : opened)
    },
    ...overrides,
  }
}

function observer() {
  return vi.fn<ContactRegistry['observe']>(() => Promise.resolve('known'))
}

const PERIODS = [
  { userId: ME, joinedSeq: 0, leftSeq: null },
  { userId: BOB, joinedSeq: 0, leftSeq: null },
]
const VIEW = { memberships: PERIODS, lastServerSeq: 10 }

describe('entities/message : vérification d’un message reçu (7.7)', () => {
  it('NR-03, ADR 0049 (décision 4) : un jeton absent ou faux donne integrity_failed, sans ouvrir le message', async () => {
    const certificate = vi.fn(() => Promise.resolve(CERT))
    const timestamp = vi.fn(() => Promise.resolve(false))
    const given = deps(verified(1), { certificate, timestamp })

    const entry = await openEntry(given, item(1), CONV)

    expect(timestamp).toHaveBeenCalledWith(item(1))
    expect(entry.opened).toBe('integrity_failed')
    expect(entry.signed).toBeNull()
    expect(certificate).not.toHaveBeenCalled()
    expect(given.contexts).toHaveLength(0)
  })

  it('KEY-14, ADR 0049 (décision 8) : la révocation retenue est la plus ancienne du serveur et de la CRL', async () => {
    const fromCrl = deps(verified(1), {
      certificate: () => Promise.resolve({ ...CERT, revokedAt: RECEIVED + 9 }),
      revocation: () => Promise.resolve(RECEIVED + 5),
    })
    const fromServer = deps(verified(1), {
      certificate: () => Promise.resolve({ ...CERT, revokedAt: RECEIVED + 3 }),
      revocation: () => Promise.resolve(RECEIVED + 5),
    })

    await openEntry(fromCrl, item(1), CONV)
    await openEntry(fromServer, item(1), CONV)

    expect(fromCrl.contexts[0]).toMatchObject({ senderRevokedAt: RECEIVED + 5 })
    expect(fromServer.contexts[0]).toMatchObject({ senderRevokedAt: RECEIVED + 3 })
  })

  it('KEY-14 : une révocation connue par la seule CRL compte comme celle du serveur, sans écrire le registre', async () => {
    const given = deps(verified(1), { revocation: () => Promise.resolve(RECEIVED + 5) })

    const entry = await openEntry(given, item(1), CONV)

    expect(given.contexts[0]).toMatchObject({ senderRevokedAt: RECEIVED + 5 })
    expect(given.compare).toHaveBeenCalledOnce()
    expect(given.observe).not.toHaveBeenCalled()
    expect(entry.signed?.revoked).toBe(true)
  })

  it('KEY-13 : une CRL périmée et pas encore relue laisse le message en attente (échec fermé)', async () => {
    const given = deps(verified(1), {
      revocation: () => Promise.reject(new Error('liste de révocation périmée')),
    })

    await expect(openEntry(given, item(1), CONV)).rejects.toThrow()
    expect(given.contexts).toHaveLength(0)
  })

  it('7.7 étape 6, ADR 0043 point 10 : le certificat de l’émetteur et sa révocation passent à openMessage, jugés à serverReceivedAt', async () => {
    const given = deps(verified(1), {
      certificate: () => Promise.resolve({ ...CERT, revokedAt: RECEIVED - 1 }),
    })

    await openEntry(given, item(1), CONV)

    expect(given.contexts).toHaveLength(1)
    expect(given.contexts[0]).toMatchObject({
      senderCertificate: { serial: SERIAL },
      receivedAt: RECEIVED,
      senderRevokedAt: RECEIVED - 1,
    })
    expect(given.contexts[0]).not.toHaveProperty('senderCertificate.revokedAt')
  })

  it('NR-01 : un message vérifié rend son corps et son état verified', async () => {
    const entry = await openEntry(deps(verified(1)), item(1), CONV)

    expect(present([entry], VIEW)).toEqual([
      {
        messageId: '0193a1b2-0000-7000-8000-000000000001',
        serverSeq: 1,
        serverReceivedAt: RECEIVED,
        status: 'verified',
        senderId: BOB,
        claimedSenderId: null,
        body: 'bonjour 1',
        signerIkPublic: null,
        payloadHash: new Uint8Array(32),
        recipientIds: [ME, BOB],
        senderUsername: 'bob',
      },
    ])
  })

  it('ADR 0061 (décision 3) : l’identifiant de l’auteur vient du seul certificat vérifié, jamais d’un refus', async () => {
    const refusedEntry = await openEntry(deps({ status: 'signature_invalid' }), item(1), CONV)

    expect(present([refusedEntry], VIEW)[0]?.senderUsername).toBeUndefined()
    expect(pendingView(item(2)).senderUsername).toBeUndefined()
  })

  it('NR-04 : un message refusé ou en attente n’a ni empreinte à accuser ni destinataires', async () => {
    const refusedEntry = await openEntry(deps({ status: 'signature_invalid' }), item(1), CONV)

    expect(present([refusedEntry], VIEW)[0]).toMatchObject({
      payloadHash: null,
      recipientIds: null,
    })
    expect(pendingView(item(2))).toMatchObject({ payloadHash: null, recipientIds: null })
  })

  it.each([
    [
      'un certificat inconnu ou hors d’accès',
      { certificate: () => Promise.resolve(undefined) },
      'signature_invalid',
    ],
    ['une enveloppe sans numéro de série', {}, 'integrity_failed'],
  ] as const)('7.7, échec fermé : %s ne s’ouvre pas', async (_cas, overrides, status) => {
    const envelope =
      status === 'integrity_failed' ? { ...item(1), envelope: { messageId: 'x' } } : item(1)
    const given = deps(verified(1), overrides)

    const [view] = present([await openEntry(given, envelope, CONV)], VIEW)

    expect(view).toMatchObject({ status, body: null })
    expect(given.contexts).toEqual([])
  })

  it('7.7 : un refus de shared/crypto masque le contenu', async () => {
    const [view] = present(
      [await openEntry(deps({ status: 'undecryptable' }), item(1), CONV)],
      VIEW,
    )

    expect(view).toMatchObject({ status: 'undecryptable', body: null, senderId: null })
  })

  it('ADR 0048 (décision 8) : un message refusé garde l’émetteur annoncé en clair par l’enveloppe, jamais comme auteur', async () => {
    const claimed = { ...item(1), envelope: { ...item(1).envelope, senderId: BOB.toUpperCase() } }
    const malformed = { ...item(2), envelope: { ...item(2).envelope, senderId: 'pas-un-uuid' } }

    const views = present(
      [
        await openEntry(deps({ status: 'signature_invalid' }), claimed, CONV),
        await openEntry(deps({ status: 'signature_invalid' }), malformed, CONV),
      ],
      VIEW,
    )

    expect(views.map((view) => [view.senderId, view.claimedSenderId])).toEqual([
      [null, BOB],
      [null, null],
    ])
  })

  it('KEY-50, KEY-51 : le registre observe la clé de l’émetteur ; une nouvelle clé donne key_changed', async () => {
    const given = deps(verified(1))
    vi.mocked(given.observe).mockResolvedValue('changed')

    const [view] = present([await openEntry(given, item(1), CONV)], VIEW)

    expect(given.observe).toHaveBeenCalledWith(BOB, {
      certSerial: new Uint8Array(16).fill(1),
      ikPublic: new Uint8Array(32).fill(7),
      notBefore: CERT.notBefore,
    })
    expect(view).toMatchObject({ status: 'key_changed', body: 'bonjour 1' })
    // ADR 0047 décision 12 : l'IK à montrer, à repasser telle quelle à l'acceptation.
    expect(view?.signerIkPublic).toEqual(new Uint8Array(32).fill(7))
  })

  it('KEY-50 : ses propres messages ne passent pas par le registre', async () => {
    const given = deps(verified(1, { senderId: ME }))

    await openEntry(given, item(1), CONV)

    expect(given.observe).not.toHaveBeenCalled()
  })

  it('7.7 étapes 8 et 10 : destinataires hors des périodes, horloge décalée', async () => {
    const mismatch = await openEntry(
      deps(verified(1, { recipientIds: [ME, BOB, CAROL] })),
      item(1),
      CONV,
    )
    const skewed = await openEntry(deps(verified(2, { sentAt: RECEIVED + 300_001 })), item(2), CONV)

    expect(present([mismatch, skewed], VIEW).map((view) => view.status)).toEqual([
      'recipients_mismatch',
      'clock_skew',
    ])
  })

  it('ADR 0046 décision 10 : au-delà de la vue lue, des destinataires inconnus laissent pending, contenu masqué, jusqu’à la vue suivante', async () => {
    const entry = await openEntry(
      deps(verified(1, { recipientIds: [ME, BOB, CAROL] })),
      item(11),
      CONV,
    )

    expect(present([entry], VIEW)[0]).toMatchObject({ status: 'pending', body: null })
    expect(
      present([entry], {
        memberships: [...PERIODS, { userId: CAROL, joinedSeq: 10, leftSeq: null }],
        lastServerSeq: 11,
      })[0],
    ).toMatchObject({ status: 'verified', body: 'bonjour 1' })
  })

  it('ADR 0047 point 1 : la séquence se rejuge quand une page plus ancienne arrive', async () => {
    const third = await openEntry(deps(verified(3)), item(3), CONV)
    const first = await openEntry(deps(verified(1)), item(1), CONV)

    expect(present([third], VIEW)[0]?.status).toBe('verified')
    expect(present([third, first], VIEW).map((view) => view.status)).toEqual(['verified', 'gap'])
  })

  it('7.7 étape 2 : un messageId déjà présent n’apparaît qu’une fois', async () => {
    const entry = await openEntry(deps(verified(1)), item(1), CONV)

    expect(present([entry, { ...entry, serverSeq: 2 }], VIEW)).toHaveLength(1)
  })

  it('7.7 étape 5 : un message signé pour une autre conversation est refusé (integrity_failed), contenu masqué', async () => {
    const entry = await openEntry(
      deps(verified(1, { conversationId: '0193a1b2-0000-7000-8000-0000000000dd' })),
      item(1),
      CONV,
    )

    expect(present([entry], VIEW)[0]).toMatchObject({ status: 'integrity_failed', body: null })
  })

  it('KEY-34, KEY-51 : un certificat révoqué depuis se compare au registre sans l’écrire ; une clé jamais acceptée donne key_changed', async () => {
    const given = deps(verified(1), {
      certificate: () => Promise.resolve({ ...CERT, revokedAt: RECEIVED + 1 }),
    })
    given.compare.mockResolvedValue('changed')

    const [view] = present([await openEntry(given, item(1), CONV)], VIEW)

    expect(view?.status).toBe('key_changed')
    expect(given.observe).not.toHaveBeenCalled()
    expect(given.compare).toHaveBeenCalledExactlyOnceWith(BOB, expect.anything(), true)
  })

  it('KEY-51 : un message recipients_mismatch consulte le registre sans l’écrire', async () => {
    const given = deps({ ...verified(1), status: 'recipients_mismatch' as const })
    given.compare.mockResolvedValue('changed')

    const [view] = present([await openEntry(given, item(1), CONV)], VIEW)

    expect(given.observe).not.toHaveBeenCalled()
    expect(view?.status).toBe('key_changed')
  })

  it('ADR 0047 décision 7, KEY-51 : un message « de soi » signé par une autre IK que celle du trousseau rend signature_invalid', async () => {
    const forged = await openEntry(
      deps(verified(1, { senderId: ME }), {
        keyring: { userId: ME, identityPublicKey: new Uint8Array(32).fill(1) } as Keyring,
      }),
      item(1),
      CONV,
    )
    const own = await openEntry(deps(verified(2, { senderId: ME })), item(2), CONV)

    expect(present([forged, own], VIEW).map((view) => [view.status, view.body])).toEqual([
      ['signature_invalid', null],
      ['verified', 'bonjour 2'],
    ])
  })

  it('SEC-01 : un numéro de série hors de la forme base64url de 16 octets ne part pas dans une URL (integrity_failed)', async () => {
    const certificate = vi.fn(() => Promise.resolve(CERT))
    const entry = await openEntry(
      deps(verified(1), { certificate }),
      { ...item(1), envelope: { messageId: 'm', senderCertSerial: '..' } },
      CONV,
    )

    expect(entry.opened).toBe('integrity_failed')
    expect(certificate).not.toHaveBeenCalled()
  })
})

describe('entities/message : étape 8 d’un message de groupe, par le journal signé (GRP-12, ADR 0051)', () => {
  const state = (seq: number, members: readonly string[]): GroupState => ({
    conversationId: CONV,
    seq,
    opHash: 'A'.repeat(43),
    arrivals: new Map(members.map((member) => [member, 1])),
    admin: BOB,
    name: 'Ski',
  })
  const GROUP_VIEW = { ...VIEW, group: { history: [state(1, [ME, BOB])] } }

  it('GRP-12 : des destinataires égaux aux membres du journal à groupSeq donnent verified, quelles que soient les périodes', async () => {
    const entry = await openEntry(deps(verified(1, { groupSeq: 1 })), item(1), CONV)

    expect(present([entry], { ...GROUP_VIEW, memberships: [] })[0]?.status).toBe('verified')
  })

  it('ADR 0051 (décision 9) : groupSeq 0 en groupe donne recipients_mismatch', async () => {
    const entry = await openEntry(deps(verified(1, { groupSeq: 0 })), item(1), CONV)

    expect(present([entry], GROUP_VIEW)[0]?.status).toBe('recipients_mismatch')
  })

  it('ADR 0051 (décision 9) : tant que le journal n’est pas vérifié, le message attend (échec fermé)', async () => {
    const entry = await openEntry(deps(verified(1, { groupSeq: 1 })), item(1), CONV)

    expect(present([entry], { ...VIEW, group: { history: null } })[0]).toMatchObject({
      status: 'pending',
      body: null,
    })
  })
})
