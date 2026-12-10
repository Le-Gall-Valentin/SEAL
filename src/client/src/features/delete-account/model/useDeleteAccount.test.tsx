import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring'
import { GroupOpSignerProvider } from '@/entities/message'
import type { Account } from '@/entities/session'
import { type KeyStore, openKeyStore } from '@/shared/crypto'
import { ApiError } from '@/shared/lib'
import type { IDeleteAccountApi } from '../api/IDeleteAccountApi'
import { DeleteAccountApiProvider } from './deleteAccountApiPort'
import { useDeleteAccount } from './useDeleteAccount'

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
const USER = '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b11'

let opened = 0

async function setup(deleteAccount: IDeleteAccountApi['deleteAccount']) {
  opened++
  const store = await openKeyStore(`seal-test-suppression-${String(Date.now())}-${String(opened)}`)
  const left: string[] = []
  const api: IDeleteAccountApi = {
    reauthenticate: () => Promise.resolve(),
    conversations: () => Promise.resolve([]),
    leave: () => Promise.resolve(),
    deleteAccount,
    leaveApp: () => {
      left.push('/connexion')
    },
  }
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <KeyStoreProvider api={store}>
        <GroupOpSignerProvider
          api={{
            act: () => Promise.reject(new Error('inutilisé')),
            create: () => Promise.reject(new Error('inutilisé')),
          }}
        >
          <DeleteAccountApiProvider api={api}>{children}</DeleteAccountApiProvider>
        </GroupOpSignerProvider>
      </KeyStoreProvider>
    </QueryClientProvider>
  )
  const { result } = await renderHook(() => useDeleteAccount(ACCOUNT, () => undefined), { wrapper })
  return { result, store, left }
}

/** La base est-elle encore ouverte et lisible ? Effacée, sa connexion est fermée (KEY-42). */
async function readable(store: KeyStore): Promise<boolean> {
  return store.loadKeyring(USER).then(
    () => true,
    () => false,
  )
}

describe('features/delete-account : effacement des clés', () => {
  it('ACC-07, KEY-42 : la suppression réussie efface la base des clés de l’appareil, puis quitte vers /connexion', async () => {
    const { result, store, left } = await setup(() => Promise.resolve())
    expect(await readable(store)).toBe(true)

    result.current.submit('valentin.dupont', 'ma phrase de passe')

    await expect.poll(() => left).toEqual(['/connexion'])
    expect(await readable(store)).toBe(false)
  })

  it('ACC-07 : un DELETE refusé garde les clés de l’appareil', async () => {
    const { result, store, left } = await setup(() =>
      Promise.reject(new ApiError(500, 'INTERNAL_ERROR')),
    )

    result.current.submit('valentin.dupont', 'ma phrase de passe')

    await expect.poll(() => result.current.formFailure).not.toBeNull()
    expect(left).toEqual([])
    expect(await readable(store)).toBe(true)
  })
})
