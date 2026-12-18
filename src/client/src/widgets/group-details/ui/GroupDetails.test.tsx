import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GroupOpSignerProvider, type IGroupOpSigner } from '@/entities/message'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import type { Conversation, Member } from '@/entities/conversation'
import { type Friend, FriendsApiProvider } from '@/entities/friend'
import { KeyStoreProvider } from '@/entities/keyring'
import { AddMembersApiProvider } from '@/features/add-group-members'
import { LeaveGroupApiProvider } from '@/features/leave-group'
import { RemoveMemberApiProvider } from '@/features/remove-group-member'
import { RenameGroupApiProvider } from '@/features/rename-group'
import { ApiError, isolate } from '@/shared/lib'
import { GroupDetails } from './GroupDetails'

const ME = 'me'
const member = (
  userId: string,
  username: string,
  displayName: string,
  role: Member['role'] = 'MEMBER',
): Member => ({
  userId,
  username,
  displayName,
  role,
  deleted: false,
})
const CAMILLE = member('u1', 'camille.t', 'Camille Tremblay')
const MATHIS = member('u2', 'mathis_b', 'Mathis Bouchard')
type Store = Parameters<typeof KeyStoreProvider>[0]['api']
type Contact = NonNullable<Awaited<ReturnType<Store['loadContact']>>>

/** KEY-52 : la clé d'un membre vue par l'appareil ; `changed` : une nouvelle attend (KEY-51). */
function contact(userId: string, state: 'verified' | 'unverified' | 'changed'): Contact {
  return {
    ownerId: ME,
    userId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: new Uint8Array(32).fill(2),
    notBefore: 0,
    firstSeenAt: 0,
    verifiedAt: state === 'verified' ? 1 : null,
    pending:
      state === 'changed'
        ? {
            certSerial: new Uint8Array(16).fill(3),
            ikPublic: new Uint8Array(32).fill(4),
            notBefore: 0,
            seenAt: 1,
          }
        : null,
    formerIkPublics: [],
  }
}

function storeWith(contacts: readonly Contact[], ownIk: Uint8Array | undefined): Store {
  const never = () => Promise.reject(new Error('non attendu'))
  return {
    loadKeyring: never,
    saveKeyring: never,
    loadCertificate: (userId) =>
      Promise.resolve(
        userId === ME && ownIk !== undefined
          ? {
              serial: new Uint8Array(16).fill(1),
              issuerKeyId: new Uint8Array(8).fill(2),
              subjectId: ME,
              username: 'moi',
              ikPublic: ownIk,
              notBefore: 0,
              notAfter: 1,
              usage: 3,
              signature: new Uint8Array(64).fill(3),
            }
          : undefined,
      ),
    loadAuthority: never,
    loadContact: (_owner, userId) =>
      Promise.resolve(contacts.find((known) => known.userId === userId)),
    updateContact: never,
    loadGroupHead: () => Promise.resolve(undefined),
    advanceGroupHead: () => Promise.resolve(),
    close: () => undefined,
  }
}

const asFriend = (m: Member): Friend => ({
  userId: m.userId,
  username: m.username,
  displayName: m.displayName,
  friendsSince: new Date(0),
  lastInteractionAt: null,
  interactionCount30d: 0,
})

function group(role: Member['role']): Conversation {
  return {
    id: 'g-1',
    type: 'GROUP',
    name: 'Équipe 8INF138',
    members: [
      member(ME, 'moi', 'Moi Même', role),
      CAMILLE,
      MATHIS,
      member('u3', 'ines.c', 'Inès Côté', role === 'ADMIN' ? 'MEMBER' : 'ADMIN'),
    ],
    createdAt: new Date(2026, 9, 28, 12),
    lastServerSeq: 0,
    lastSenderSeq: null,
    memberships: [],
    lastEnvelope: null,
    unreadCount: 0,
    left: false,
  }
}

async function show(
  conversation: Conversation,
  variant: 'aside' | 'drawer',
  apis: {
    leave?: () => Promise<void>
    exclude?: () => Promise<void>
    rename?: () => Promise<Conversation>
    friends?: () => Promise<{ items: Friend[]; next: string | null }>
    /** ADR 0052 (décision 5) : le verdict du journal ; vérifié, avec tous les membres, par défaut. */
    standing?: { state: string; members: readonly string[] | null }
    /** KEY-52 : les clés vues par l'appareil, et celle de l'utilisateur. */
    contacts?: readonly Contact[]
    ownIk?: Uint8Array
  } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(
    ['group-verdict', conversation.id],
    apis.standing ?? {
      state: 'verified',
      members: conversation.members.map((shown) => shown.userId),
    },
  )
  const onLeft = vi.fn()
  const onClose = vi.fn()
  const exclude = vi.fn(apis.exclude ?? (() => Promise.resolve()))
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <FriendsApiProvider
        api={{
          friends:
            apis.friends ?? (() => Promise.resolve({ items: [asFriend(CAMILLE)], next: null })),
          receivedRequests: () => Promise.resolve({ items: [], next: null }),
          sentRequests: () => Promise.resolve({ items: [], next: null }),
        }}
      >
        <AddMembersApiProvider api={{ admit: () => Promise.resolve(conversation) }}>
          <RenameGroupApiProvider
            api={{ rename: apis.rename ?? (() => Promise.resolve(conversation)) }}
          >
            <RemoveMemberApiProvider api={{ exclude }}>
              <LeaveGroupApiProvider api={{ leave: apis.leave ?? (() => Promise.resolve()) }}>
                <GroupOpSignerProvider api={SIGNER}>
                  <KeyStoreProvider api={storeWith(apis.contacts ?? [], apis.ownIk)}>
                    {children}
                  </KeyStoreProvider>
                </GroupOpSignerProvider>
              </LeaveGroupApiProvider>
            </RemoveMemberApiProvider>
          </RenameGroupApiProvider>
        </AddMembersApiProvider>
      </FriendsApiProvider>
    </QueryClientProvider>
  )
  const ui = (shown: Conversation) => (
    <Wrapper>
      <GroupDetails
        me={ME}
        conversation={shown}
        variant={variant}
        open
        onClose={onClose}
        onLeft={onLeft}
      />
    </Wrapper>
  )
  const screen = await render(ui(conversation))
  const rerender = (shown: Conversation) => screen.rerender(ui(shown))
  return { screen, onLeft, onClose, exclude, rerender }
}

/** GRP-10 : doublure du signataire ; la signature est éprouvée dans entities/message et shared/crypto. */
const SIGNER: IGroupOpSigner = {
  act: (_me, _id, _type, _targets, _name, send) =>
    send({
      seq: 2,
      prevHash: 'A'.repeat(43),
      actorCertSerial: 'A'.repeat(22),
      at: '2026-12-03T10:00:00.000Z',
      signature: 'A'.repeat(86),
    }),
  create: (_me, _members, _name, send) =>
    send('01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9', {
      seq: 1,
      prevHash: 'A'.repeat(43),
      actorCertSerial: 'A'.repeat(22),
      at: '2026-12-03T10:00:00.000Z',
      signature: 'A'.repeat(86),
    }),
}

describe('widgets/group-details : infos du groupe (GRP-03, GRP-04, ADR 0041)', () => {
  it('GRP-03, ADR 0041 (point 5) : l’administrateur renomme et retire les autres ; méta sans créateur', async () => {
    const { screen } = await show(group('ADMIN'), 'aside')

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Infos du groupe' }))
      .toBeVisible()
    await expect.element(screen.getByText('4 membres · Créé le 28 oct.')).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Renommer le groupe' })).toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Les messages sont chiffrés pour chaque membre et signés par leur auteur.',
        ),
      )
      .toBeVisible()
    await expect
      .element(
        screen.getByRole('button', { name: `Retirer ${isolate('Camille Tremblay')} du groupe` }),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: `Retirer ${isolate('Moi Même')} du groupe` }))
      .not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Fermer le panneau' })).toBeVisible()
  })

  it('GRP-04 : « Vous », « Admin » et « Pas dans vos amis » pour un membre qui n’est pas un ami', async () => {
    const { screen } = await show(group('ADMIN'), 'aside')
    await expect.element(screen.getByText('Pas dans vos amis').first()).toBeVisible()
    const rows = screen
      .getByRole('listitem')
      .all()
      .map((row) => row.element().textContent)

    expect(rows[0]).toMatch(/Vous.*Admin/u)
    expect(rows[1]).not.toMatch(/Pas dans vos amis/u)
    expect(rows[2]).toMatch(/Mathis Bouchard.*Pas dans vos amis.*@mathis_b/u)
  })

  it('GRP-03, maquette Conv-Tablette : un membre ajoute et part, sans renommer ni retirer ; tiroir à « Fermer »', async () => {
    const { screen } = await show(group('MEMBER'), 'drawer')

    await expect.element(screen.getByRole('dialog', { name: 'Infos du groupe' })).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Renommer le groupe' }))
      .not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: /^Retirer/u })).not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Ajouter des membres' })).toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Vous pouvez ajouter uniquement vos amis. Les membres ne sont pas forcément amis entre eux.',
        ),
      )
      .toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Fermer', exact: true })).toBeVisible()
  })

  it('CNV-07, ADR 0056 (décision 9) : un groupe quitté montre ses membres au départ, sans aucune action', async () => {
    const { screen } = await show({ ...group('ADMIN'), left: true }, 'aside')

    await expect.element(screen.getByText('Inès Côté')).toBeVisible()
    for (const name of ['Renommer le groupe', 'Ajouter des membres', 'Quitter le groupe']) {
      expect(screen.getByRole('button', { name }).query()).toBeNull()
    }
    expect(screen.getByRole('button', { name: /^Retirer/u }).query()).toBeNull()
  })

  it('GRP-03 : « Quitter le groupe », confirmé, ramène à la liste', async () => {
    const leave = vi.fn(() => Promise.resolve())
    const { screen, onLeft } = await show(group('MEMBER'), 'aside', { leave })

    await screen.getByRole('button', { name: 'Quitter le groupe' }).click()
    await screen.getByRole('alertdialog').getByRole('button', { name: 'Quitter le groupe' }).click()

    await expect.poll(() => onLeft.mock.calls.length).toBe(1)
  })

  it('GRP-03 : retirer un membre passe par la confirmation', async () => {
    const { screen, exclude } = await show(group('ADMIN'), 'aside')

    await screen
      .getByRole('button', { name: `Retirer ${isolate('Camille Tremblay')} du groupe` })
      .click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Retirer', exact: true })
      .click()

    await expect
      .poll(() => exclude.mock.calls)
      .toEqual([['g-1', 'u1', expect.objectContaining({ signature: 'A'.repeat(86) })]])
  })

  it('GRP-04, ADR 0041 (point 4) : un groupe d’un seul membre se dit au singulier', async () => {
    const alone: Conversation = {
      ...group('ADMIN'),
      members: [member(ME, 'moi', 'Moi Même', 'ADMIN')],
    }
    const { screen } = await show(alone, 'aside')

    await expect.element(screen.getByText('1 membre · Créé le 28 oct.')).toBeVisible()
  })

  it('GRP-03, ADR 0035, ADR 0041 (point 3) : Échap dans un dialogue ouvert depuis le tiroir ne ferme que ce dialogue', async () => {
    const { screen, onClose } = await show(group('ADMIN'), 'drawer')

    await screen.getByRole('button', { name: 'Renommer le groupe' }).click()
    await expect.element(screen.getByRole('dialog', { name: 'Renommer le groupe' })).toBeVisible()
    await userEvent.keyboard('{Escape}')

    await expect
      .element(screen.getByRole('dialog', { name: 'Renommer le groupe' }))
      .not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('GRP-03, ADR 0035 : pendant un envoi, Échap ne ferme ni le dialogue ni le tiroir', async () => {
    const { screen, onClose } = await show(group('ADMIN'), 'drawer', {
      rename: () => new Promise(() => undefined),
    })

    await screen.getByRole('button', { name: 'Renommer le groupe' }).click()
    await screen.getByRole('textbox', { name: 'Nom du groupe' }).fill('Autre nom')
    await screen.getByRole('button', { name: 'Enregistrer' }).click()
    await userEvent.keyboard('{Escape}')

    await expect.element(screen.getByRole('dialog', { name: 'Renommer le groupe' })).toBeVisible()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('GRP-03, WCAG 2.4.3 : un dialogue annulé rend le focus à son déclencheur ; après un retrait, au titre des membres', async () => {
    const { screen } = await show(group('ADMIN'), 'aside')

    await screen.getByRole('button', { name: 'Renommer le groupe' }).click()
    await screen.getByRole('button', { name: 'Annuler' }).click()
    await expect.element(screen.getByRole('button', { name: 'Renommer le groupe' })).toHaveFocus()

    await screen
      .getByRole('button', { name: `Retirer ${isolate('Camille Tremblay')} du groupe` })
      .click()
    await screen
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Retirer', exact: true })
      .click()
    await expect.element(screen.getByRole('heading', { level: 3, name: '4 membres' })).toHaveFocus()
  })

  it('GRP-04, ADR 0041 (point 3) : sur téléphone, le tiroir devient une feuille plein écran', async () => {
    await page.viewport(390, 844)
    try {
      const { screen } = await show(group('MEMBER'), 'drawer')
      const sheet = screen
        .getByRole('dialog', { name: 'Infos du groupe' })
        .element()
        .getBoundingClientRect()

      expect(Math.round(sheet.width)).toBe(390)
      expect(Math.round(sheet.height)).toBe(844)
    } finally {
      await page.viewport(1280, 800)
    }
  })

  it('GRP-04, A10 : tant que la liste d’amis n’est pas lue, aucun membre n’a l’air d’un ami ; un échec se réessaie', async () => {
    const pending = await show(group('ADMIN'), 'aside', {
      friends: () => new Promise(() => undefined),
    })
    await expect
      .element(pending.screen.getByRole('heading', { level: 3, name: '4 membres' }))
      .toBeVisible()
    await expect.element(pending.screen.getByText('Mathis Bouchard')).not.toBeInTheDocument()
    await pending.screen.unmount()

    let calls = 0
    const { screen } = await show(group('ADMIN'), 'aside', {
      friends: () => {
        calls += 1
        return calls === 1
          ? Promise.reject(new TypeError('Failed to fetch'))
          : Promise.resolve({ items: [asFriend(CAMILLE)], next: null })
      },
    })
    await screen.getByRole('button', { name: 'Réessayer' }).click()
    await expect.element(screen.getByText('Pas dans vos amis').first()).toBeVisible()
  })

  it('GRP-03, WCAG 2.4.3 : refus FORBIDDEN au renommage, le lien disparu, le focus va au titre des membres', async () => {
    const { screen, rerender } = await show(group('ADMIN'), 'aside', {
      rename: () => Promise.reject(new ApiError(403, 'FORBIDDEN')),
    })
    await screen.getByRole('button', { name: 'Renommer le groupe' }).click()
    await screen.getByRole('textbox', { name: 'Nom du groupe' }).fill('Ski')
    await screen.getByRole('button', { name: 'Enregistrer' }).click()
    await expect
      .element(screen.getByText('Vous n’êtes plus administrateur de ce groupe.'))
      .toBeVisible()

    await rerender(group('MEMBER'))
    await screen.getByRole('button', { name: 'Annuler' }).click()

    await expect.element(screen.getByRole('heading', { level: 3, name: '4 membres' })).toHaveFocus()
  })

  it('ACC-03 : un nom de groupe chargé de marques combinantes reste dans son titre', async () => {
    const { screen } = await show({ ...group('ADMIN'), name: `Z${'\u0301'.repeat(60)}` }, 'aside')

    const title = screen.getByRole('heading', { level: 3 }).first().element()
    expect(getComputedStyle(title).overflowY).toBe('hidden')
  })

  it('ADR 0052 décision 5 : sur un groupe compromis, ni ajout, ni renommage, ni retrait ; « Quitter » reste ; le membre hors du journal n’est pas listé', async () => {
    const { screen } = await show(group('ADMIN'), 'aside', {
      standing: { state: 'compromised', members: [ME, 'u1', 'u3'] },
    })

    await expect.element(screen.getByText('3 membres · Créé le 28 oct.')).toBeVisible()
    await expect.element(screen.getByText('Camille Tremblay')).toBeVisible()
    await expect.element(screen.getByText('Mathis Bouchard')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Renommer le groupe' }))
      .not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Ajouter des membres' }))
      .not.toBeInTheDocument()
    await expect
      .element(
        screen.getByRole('button', { name: `Retirer ${isolate('Camille Tremblay')} du groupe` }),
      )
      .not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Quitter le groupe' })).toBeVisible()
  })

  it('ADR 0052 décision 5 : en attente de vérification, pas d’action de groupe, la liste du serveur', async () => {
    const { screen } = await show(group('ADMIN'), 'aside', {
      standing: { state: 'pending', members: null },
    })

    await expect.element(screen.getByText('Mathis Bouchard')).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Ajouter des membres' }))
      .not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: /^Retirer / })).not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Quitter le groupe' })).toBeVisible()
  })

  it('GRP-03, ADR 0053 décision 8 : sans ajout offert, le tiroir ne montre pas l’aide d’ajout', async () => {
    const { screen } = await show(group('ADMIN'), 'drawer', {
      standing: { state: 'compromised', members: [ME, 'u1', 'u3'] },
    })

    await expect.element(screen.getByRole('button', { name: 'Quitter le groupe' })).toBeVisible()
    await expect
      .element(screen.getByText('Vous pouvez ajouter uniquement vos amis', { exact: false }))
      .not.toBeInTheDocument()
  })
})

describe('KEY-52, ADR 0054 (décision 7) : empreinte et état de la clé des membres (Conv-Ordinateur, Conv-Tablette)', () => {
  it('KEY-52 : « Clé vérifiée », « Clé non vérifiée », « Clé modifiée » et le motif de 30 px, en lecture seule', async () => {
    const { screen } = await show(group('MEMBER'), 'aside', {
      contacts: [contact('u1', 'verified'), contact('u2', 'changed'), contact('u3', 'unverified')],
      ownIk: new Uint8Array(32).fill(7),
    })
    const row = (name: string) => screen.getByRole('listitem').filter({ hasText: name })

    await expect.poll(() => row('Camille Tremblay').element().textContent).toContain('Clé vérifiée')
    await expect.poll(() => row('Mathis Bouchard').element().textContent).toContain('Clé modifiée')
    await expect.poll(() => row('Inès Côté').element().textContent).toContain('Clé non vérifiée')
    await expect
      .element(row('Camille Tremblay').getByRole('img', { name: /^Motif de la clé / }))
      .toBeVisible()
    // « Vous » : votre motif, sans état.
    await expect.element(row('Vous').getByRole('img', { name: /^Motif de la clé / })).toBeVisible()
    expect(row('Vous').element().textContent).not.toMatch(/Clé/)
    expect(
      screen.getByRole('button', { name: /Marquer comme vérifiée|Comparer/ }).query(),
    ).toBeNull()
  })

  it('KEY-52, échec fermé : un membre dont aucune clé n’a été vue n’a ni motif ni état', async () => {
    const { screen } = await show(group('MEMBER'), 'aside', {
      contacts: [contact('u1', 'verified')],
    })
    const row = (name: string) => screen.getByRole('listitem').filter({ hasText: name })

    await expect.poll(() => row('Camille Tremblay').element().textContent).toContain('Clé vérifiée')
    expect(row('Mathis Bouchard').element().textContent).not.toMatch(/Clé/)
    expect(row('Mathis Bouchard').element().querySelector('[role="img"]')).toBeNull()
  })
})
