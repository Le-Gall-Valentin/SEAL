import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { Member } from '@/entities/conversation'
import { KeyStoreProvider } from '@/entities/keyring'
import { isolate } from '@/shared/lib'
import { ConversationSecurity } from './ConversationSecurity'

type FakeStore = Parameters<typeof KeyStoreProvider>[0]['api']
type Entry = NonNullable<Awaited<ReturnType<FakeStore['loadContact']>>>
type Certificate = NonNullable<Awaited<ReturnType<FakeStore['loadCertificate']>>>

// Vecteurs de PROTOCOL.md 4.6 (src/protocol/vectors/fingerprint.json).
const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
    char.charCodeAt(0),
  )
const OLD_IK = bytes('PUAXw-hDiVqStwqnTRt-vJyYLM8uxJaMwM1V8Sr0Zgw')
const OLD_FPR = '94DFD5FEA26895E744FAE00344AE405BF7AB0BCFBAED1196E6E25C4F655B43DE'
const NEW_IK = bytes('_FHNjmIYoaONpH7QAjDwWAgW7RO6MwOsXeuRFUiQgCU')
const NEW_FPR = '101AD499142B13B316E6B7E2885CD9DB6B00A540CB80EDBD1776B35519ADC7AC'
const MY_IK = bytes('11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo')
const MY_FPR = 'CAB3478DE35E12CADC6CADF809C666077CE9FA91E9AA2436E35CF19C8B5C7684'
/** Les 16 blocs, séparés par des espaces, comme les copie « Copier l’empreinte ». */
const shown = (fingerprint: string) => fingerprint.match(/.{4}/g)?.join(' ') ?? ''

/** Le texte d'une carte : les 16 blocs y sont des cellules d'une grille, sans séparateur. */
const textOf = (card: { element: () => Element }) => () => card.element().textContent

const CAMILLE_NAME = isolate('Camille')
const THEIR_KEY = `Clé de ${isolate('Camille Tremblay')}`

const ME: Member = {
  userId: '0192f7a1-0000-7000-8000-0000000000a1',
  username: 'valentin.dupont',
  displayName: 'Valentin Dupont',
  role: 'MEMBER',
  deleted: false,
}
const CAMILLE: Member = {
  userId: '0192f7a1-0000-7000-8000-0000000000c1',
  username: 'camille.tremblay',
  displayName: 'Camille Tremblay',
  role: 'MEMBER',
  deleted: false,
}

function entry(state: 'changed' | 'unverified' | 'verified'): Entry {
  return {
    ownerId: ME.userId,
    userId: CAMILLE.userId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: OLD_IK,
    notBefore: 0,
    firstSeenAt: 0,
    verifiedAt: state === 'verified' ? 10 : null,
    pending:
      state === 'changed'
        ? { certSerial: new Uint8Array(16).fill(3), ikPublic: NEW_IK, notBefore: 0, seenAt: 5 }
        : null,
    formerIkPublics: [],
  }
}

const CERTIFICATE: Certificate = {
  serial: new Uint8Array(16).fill(1),
  issuerKeyId: new Uint8Array(8).fill(2),
  subjectId: ME.userId,
  username: ME.username,
  ikPublic: MY_IK,
  notBefore: 1_764_300_000_000,
  notAfter: 1_798_600_000_000,
  usage: 3,
  signature: new Uint8Array(64).fill(3),
}

async function show(
  state: 'changed' | 'unverified' | 'verified' | 'unknown',
  options: {
    direct?: boolean
    variant?: 'aside' | 'drawer'
    /** Avant chaque écriture du registre : un rejet simule une panne du stockage, une attente une écriture lente. */
    beforeUpdate?: () => Promise<void>
  } = {},
) {
  const entries = new Map<string, Entry>(
    state === 'unknown' ? [] : [[CAMILLE.userId, entry(state)]],
  )
  const never = () => Promise.reject(new Error('non attendu'))
  const updateContact = vi.fn<FakeStore['updateContact']>(async (_ownerId, userId, change) => {
    await options.beforeUpdate?.()
    const next = change(entries.get(userId))
    entries.set(userId, next)
    return next
  })
  const store: FakeStore = {
    loadKeyring: never,
    saveKeyring: never,
    loadCertificate: (userId) => Promise.resolve(userId === ME.userId ? CERTIFICATE : undefined),
    loadAuthority: never,
    loadContact: (_ownerId, userId) => Promise.resolve(entries.get(userId)),
    updateContact,
    loadGroupHead: () => Promise.resolve(undefined),
    advanceGroupHead: () => Promise.resolve(),
    close: () => undefined,
  }
  const onClose = vi.fn()
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
    </QueryClientProvider>
  )
  const screen = await render(
    <ConversationSecurity
      you={ME}
      contact={CAMILLE}
      direct={options.direct ?? true}
      variant={options.variant ?? 'aside'}
      open
      onClose={onClose}
    />,
    { wrapper },
  )
  return { screen, entries, onClose, updates: updateContact }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('KEY-52, ADR 0054 (décision 6) : panneau « Sécurité de la conversation » (Securite-Ordinateur)', () => {
  it('KEY-51, KEY-52 : clé modifiée, les textes de la maquette, et les deux empreintes calculées', async () => {
    const { screen } = await show('changed')

    const panel = screen.getByRole('complementary', { name: 'Sécurité de la conversation' })
    await expect.element(panel).toBeVisible()
    await expect
      .element(
        screen.getByText(
          `Chaque message est chiffré pour ${CAMILLE_NAME} et pour vous, puis signé par son auteur.`,
        ),
      )
      .toBeVisible()
    const alert = screen.getByRole('alert')
    await expect.poll(textOf(alert)).toContain(`La clé de ${CAMILLE_NAME} a changé`)
    await expect
      .poll(textOf(alert))
      .toContain(
        `${CAMILLE_NAME} a réinitialisé son identité SEAL ; un nouvel appareil, lui, garde la même clé. Ses messages portent un sceau ambre tant que vous n’avez pas vérifié ou accepté cette clé.`,
      )
    const theirs = screen.getByRole('group', { name: THEIR_KEY })
    await expect.poll(textOf(theirs)).toContain('@camille.tremblay')
    // La clé à comparer est la nouvelle, celle en attente (KEY-51).
    await expect.poll(textOf(theirs)).toContain(NEW_FPR)
    const mine = screen.getByRole('group', { name: 'Votre clé' })
    await expect.poll(textOf(mine)).toContain('@valentin.dupont')
    await expect.poll(textOf(mine)).toContain(MY_FPR)
    await expect
      .element(
        screen.getByText(
          `Comparez ces empreintes en personne avec ${CAMILLE_NAME}, écran contre écran, ou scannez son QR. Si le motif et les blocs correspondent, marquez la clé comme vérifiée.`,
        ),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: `Scanner le QR de ${CAMILLE_NAME}` }))
      .toBeVisible()
    await expect
      .element(mine.getByRole('button', { name: 'Afficher le QR de votre clé' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Marquer comme vérifiée' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Accepter sans vérifier' }))
      .toBeVisible()
  })

  it('KEY-52, constat 18 de l’audit fonctionnel : une clé déjà vérifiée n’invite plus à la marquer comme vérifiée', async () => {
    const { screen } = await show('verified')

    await expect
      .element(
        screen.getByText(
          `Comparez ces empreintes en personne avec ${CAMILLE_NAME}, écran contre écran.`,
          { exact: true },
        ),
      )
      .toBeVisible()
    expect(screen.getByText(/marquez la clé comme vérifiée/u).elements()).toHaveLength(0)
    // ADR 0062 (décision 7) : la lecture du QR n'est plus offerte, le texte ne la propose plus.
    expect(screen.getByRole('button', { name: /^Scanner le QR/u }).elements()).toHaveLength(0)
  })

  it('KEY-52 : « Marquer comme vérifiée » vérifie la clé montrée ; l’alerte et les boutons disparaissent', async () => {
    const { screen, entries } = await show('changed')
    const theirs = screen.getByRole('group', { name: THEIR_KEY })
    await expect.poll(textOf(theirs)).toContain(NEW_FPR)

    await screen.getByRole('button', { name: 'Marquer comme vérifiée' }).click()

    await expect.poll(() => entries.get(CAMILLE.userId)?.verifiedAt).not.toBeNull()
    expect(entries.get(CAMILLE.userId)?.ikPublic).toEqual(NEW_IK)
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Marquer comme vérifiée' }))
      .not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Accepter sans vérifier' }))
      .not.toBeInTheDocument()
  })

  it('KEY-51 : « Accepter sans vérifier » adopte la clé, qui reste à vérifier', async () => {
    const { screen, entries } = await show('changed')
    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(NEW_FPR)

    await screen.getByRole('button', { name: 'Accepter sans vérifier' }).click()

    await expect.poll(() => entries.get(CAMILLE.userId)?.ikPublic).toEqual(NEW_IK)
    expect(entries.get(CAMILLE.userId)?.verifiedAt).toBeNull()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Marquer comme vérifiée' }))
      .toBeVisible()
  })

  it('KEY-52 : une clé non vérifiée s’offre à la vérification, sans alerte ni « Accepter sans vérifier »', async () => {
    const { screen } = await show('unverified')

    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(OLD_FPR)
    await expect
      .element(screen.getByRole('button', { name: 'Marquer comme vérifiée' }))
      .toBeVisible()
    expect(screen.getByRole('alert').query()).toBeNull()
    expect(screen.getByRole('button', { name: 'Accepter sans vérifier' }).query()).toBeNull()
  })

  it('KEY-52 : une clé vérifiée ne montre plus que les empreintes', async () => {
    const { screen } = await show('verified')

    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(OLD_FPR)
    expect(screen.getByRole('button', { name: 'Marquer comme vérifiée' }).query()).toBeNull()
    expect(screen.getByRole('button', { name: 'Accepter sans vérifier' }).query()).toBeNull()
  })

  it('KEY-52, échec fermé : sans clé connue du contact, ni empreinte ni vérification', async () => {
    const { screen } = await show('unknown')

    await expect.poll(textOf(screen.getByRole('group', { name: 'Votre clé' }))).toContain(MY_FPR)
    expect(
      screen.getByRole('group', { name: THEIR_KEY }).element().querySelector('[role="img"]'),
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Marquer comme vérifiée' }).query()).toBeNull()
    expect(screen.getByRole('button', { name: 'Copier l’empreinte' }).query()).toBeNull()
  })

  it('KEY-52 : « Copier l’empreinte » copie les 16 blocs de la clé du contact', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const { screen } = await show('unverified')
    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(OLD_FPR)

    await screen.getByRole('button', { name: 'Copier l’empreinte' }).click()

    expect(writeText).toHaveBeenCalledExactlyOnceWith(shown(OLD_FPR))
  })

  it('ADR 0054 (décision 6) : en groupe, la phrase propre à la conversation directe n’est pas montrée', async () => {
    const { screen } = await show('changed', { direct: false })

    await expect.element(screen.getByRole('alert')).toBeVisible()
    expect(screen.getByText(/Chaque message est chiffré pour/).query()).toBeNull()
  })

  it('KEY-52, A10 : une panne du stockage laisse la clé non vérifiée, et « Marquer comme vérifiée » réessayable', async () => {
    const { screen, entries, updates } = await show('unverified', {
      beforeUpdate: () => Promise.reject(new DOMException('stockage indisponible')),
    })
    const button = screen.getByRole('button', { name: 'Marquer comme vérifiée' })
    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(OLD_FPR)

    await button.click()

    await expect.poll(() => updates.mock.calls.length).toBe(1)
    await expect.element(button).toBeEnabled()
    expect(entries.get(CAMILLE.userId)?.verifiedAt).toBeNull()
    expect(document.activeElement).not.toBe(
      screen.getByRole('heading', { name: 'Sécurité de la conversation' }).element(),
    )
  })

  it('KEY-52 : un second clic pendant l’écriture ne vérifie pas deux fois', async () => {
    const { promise: written, resolve: write } = Promise.withResolvers<undefined>()
    const { screen, entries, updates } = await show('unverified', { beforeUpdate: () => written })
    const button = screen.getByRole('button', { name: 'Marquer comme vérifiée' })
    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(OLD_FPR)

    await button.click()
    await expect.element(button).toBeDisabled()
    ;(button.element() as HTMLButtonElement).click()
    write(undefined)

    await expect.poll(() => entries.get(CAMILLE.userId)?.verifiedAt).not.toBeNull()
    expect(updates).toHaveBeenCalledTimes(1)
  })

  it('KEY-51, KEY-52 : une clé arrivée entre l’affichage et le clic n’est pas vérifiée à la place de celle montrée', async () => {
    const { screen, entries } = await show('unverified')
    await expect.poll(textOf(screen.getByRole('group', { name: THEIR_KEY }))).toContain(OLD_FPR)
    // Une nouvelle clé de Camille entre au registre sans que l'écran ait encore été relu.
    entries.set(CAMILLE.userId, {
      ...entry('unverified'),
      pending: {
        certSerial: new Uint8Array(16).fill(3),
        ikPublic: NEW_IK,
        notBefore: 0,
        seenAt: 5,
      },
    })

    await screen.getByRole('button', { name: 'Marquer comme vérifiée' }).click()

    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(entries.get(CAMILLE.userId)).toMatchObject({ verifiedAt: null, ikPublic: OLD_IK })
    expect(entries.get(CAMILLE.userId)?.pending?.ikPublic).toEqual(NEW_IK)
  })

  it('ADR 0054 (décision 6) : l’aside se ferme par « Fermer le panneau », le tiroir par « Fermer »', async () => {
    const aside = await show('verified')
    await aside.screen.getByRole('button', { name: 'Fermer le panneau' }).click()
    expect(aside.onClose).toHaveBeenCalledTimes(1)
    await aside.screen.unmount()

    const drawer = await show('verified', { variant: 'drawer' })
    await expect
      .element(drawer.screen.getByRole('dialog', { name: 'Sécurité de la conversation' }))
      .toBeVisible()
    await drawer.screen.getByRole('button', { name: 'Fermer', exact: true }).click()
    expect(drawer.onClose).toHaveBeenCalledTimes(1)
  })
})
