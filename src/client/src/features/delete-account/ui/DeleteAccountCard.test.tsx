import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring'
import { GroupOpSignerProvider, type IGroupOpSigner } from '@/entities/message'
import type { Account } from '@/entities/session'
import { ApiError } from '@/shared/lib'
import type { ConversationMembers } from '../model/activeGroups'
import { DeleteAccountApiProvider } from '../model/deleteAccountApiPort'
import { DeleteAccountCard } from './DeleteAccountCard'

type IDeleteAccountApi = ComponentProps<typeof DeleteAccountApiProvider>['api']
type KeyStore = ComponentProps<typeof KeyStoreProvider>['api']

/** Un groupe dont le compte est encore membre (ACC-07). */
const GROUP_G1: ConversationMembers = {
  id: 'g1',
  type: 'GROUP',
  members: [{ userId: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10' }],
}

const ACCOUNT: Account = {
  id: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin.dupont',
  displayName: 'Valentin Dupont',
  email: 'valentin@uqac.ca',
  status: 'ACTIVE',
  verification: null,
  totpEnabled: false,
  recoveryCodesLeft: 0,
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
  create: () => Promise.reject(new Error('inutilisé')),
}

const never = () => Promise.reject(new Error('inattendu'))
/** L'effacement réel de la base est éprouvé par le test du modèle ; ici, un trousseau inerte. */
const STORE: KeyStore = {
  loadKeyring: never,
  saveKeyring: never,
  loadCertificate: never,
  loadAuthority: never,
  loadContact: never,
  updateContact: never,
  loadGroupHead: never,
  advanceGroupHead: never,
  close: () => undefined,
}

async function renderCard(
  fakes: Partial<IDeleteAccountApi>,
  options: { passwordSet?: boolean; onReauthRequired?: (retry: () => void) => void } = {},
) {
  const calls: string[] = []
  const api: IDeleteAccountApi = {
    reauthenticate: (password) => {
      calls.push(`reauth ${password}`)
      return Promise.resolve()
    },
    conversations: () => {
      calls.push('groupes')
      return Promise.resolve([])
    },
    leave: (conversationId) => {
      calls.push(`LEAVE ${conversationId}`)
      return Promise.resolve()
    },
    deleteAccount: (username) => {
      calls.push(`DELETE ${username}`)
      return Promise.resolve()
    },
    leaveApp: () => {
      calls.push('/connexion')
    },
    ...fakes,
  }
  const screen = await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } })}>
      <KeyStoreProvider api={STORE}>
        <GroupOpSignerProvider api={SIGNER}>
          <DeleteAccountApiProvider api={api}>
            <DeleteAccountCard
              account={ACCOUNT}
              passwordSet={options.passwordSet ?? true}
              onReauthRequired={options.onReauthRequired ?? (() => undefined)}
              headingLevel={3}
            />
          </DeleteAccountApiProvider>
        </GroupOpSignerProvider>
      </KeyStoreProvider>
    </QueryClientProvider>,
  )
  await screen.getByRole('button', { name: 'Supprimer le compte…' }).click()
  const dialog = screen.getByRole('alertdialog', {
    name: 'Supprimer définitivement votre compte ?',
  })
  return { screen, dialog, calls }
}

describe('ACC-07 : Dialogue-Suppression', () => {
  it('ACC-07 : « Supprimer définitivement » reste inactif tant que l’identifiant diffère', async () => {
    const { dialog } = await renderCard({})
    const submit = dialog.getByRole('button', { name: 'Supprimer définitivement' })

    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('ma phrase de passe')
    await dialog
      .getByLabelText(/Pour confirmer, saisissez votre identifiant/)
      .fill('valentin.dupon')
    await expect.element(submit).toBeDisabled()
    await expect.element(dialog.getByText('Identifiant confirmé')).not.toBeInTheDocument()

    await dialog
      .getByLabelText(/Pour confirmer, saisissez votre identifiant/)
      .fill('valentin.dupont')
    await expect.element(dialog.getByText('Identifiant confirmé')).toBeVisible()
    await expect.element(submit).toBeEnabled()
  })

  it('ACC-07, ADR 0055 : mot de passe, DELETE, LEAVE de chaque groupe sur 409, nouvel essai ; puis /connexion', async () => {
    let deletes = 0
    const { dialog, calls } = await renderCard({
      conversations: () => {
        calls.push('groupes')
        return Promise.resolve([GROUP_G1])
      },
      deleteAccount: (username) => {
        calls.push(`DELETE ${username}`)
        deletes++
        return deletes === 1
          ? Promise.reject(new ApiError(409, 'STALE_GROUP_STATE'))
          : Promise.resolve()
      },
    })

    await dialog
      .getByLabelText(/Pour confirmer, saisissez votre identifiant/)
      .fill('valentin.dupont')
    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('ma phrase de passe')
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click()

    await expect.poll(() => calls.at(-1)).toBe('/connexion')
    expect(calls).toEqual([
      'reauth ma phrase de passe',
      'DELETE valentin.dupont',
      'groupes',
      'LEAVE g1',
      'DELETE valentin.dupont',
      '/connexion',
    ])
  })

  it('ACC-07 : un DELETE refusé s’annonce et reste sur place', async () => {
    const { dialog, calls } = await renderCard({
      deleteAccount: () => Promise.reject(new ApiError(500, 'INTERNAL_ERROR')),
    })

    await dialog
      .getByLabelText(/Pour confirmer, saisissez votre identifiant/)
      .fill('valentin.dupont')
    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('ma phrase de passe')
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click()

    await expect.element(dialog.getByRole('alert')).toBeVisible()
    expect(calls).not.toContain('/connexion')
  })

  it('ACC-07, ADR 0055 (décision 7) : un mot de passe faux s’affiche sous son champ ; rien n’est supprimé', async () => {
    const deleteAccount = vi.fn(() => Promise.resolve())
    const { dialog } = await renderCard({
      reauthenticate: () => Promise.reject(new ApiError(401, 'INVALID_CREDENTIALS')),
      deleteAccount,
    })

    await dialog
      .getByLabelText(/Pour confirmer, saisissez votre identifiant/)
      .fill('valentin.dupont')
    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('mauvaise phrase')
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click()

    await expect.element(dialog.getByText('Mot de passe incorrect.')).toBeVisible()
    expect(deleteAccount).not.toHaveBeenCalled()
  })

  it('ACC-07, ADR 0055 (décision 7) : sans mot de passe, pas de champ ; REAUTH_REQUIRED ouvre la ré-authentification sans quitter de groupe', async () => {
    const onReauthRequired = vi.fn()
    const { dialog, calls } = await renderCard(
      {
        conversations: () => {
          calls.push('groupes')
          return Promise.resolve([GROUP_G1])
        },
        deleteAccount: () => Promise.reject(new ApiError(403, 'REAUTH_REQUIRED')),
      },
      { passwordSet: false, onReauthRequired },
    )

    await expect
      .element(dialog.getByLabelText('Mot de passe', { exact: true }))
      .not.toBeInTheDocument()
    await dialog
      .getByLabelText(/Pour confirmer, saisissez votre identifiant/)
      .fill('valentin.dupont')
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click()

    await expect.poll(() => onReauthRequired.mock.calls.length).toBe(1)
    expect(calls).not.toContain('groupes')
  })
})
