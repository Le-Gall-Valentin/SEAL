import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ComponentProps, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { type ISessionApi, SessionApiProvider, useCurrentAccount } from '@/entities/session'
import { ApiError } from '@/shared/lib'
import { TotpLoginApiProvider } from '../model/totpLoginApiPort'
import { TotpLoginPanel } from './TotpLoginPanel'

type ITotpLoginApi = ComponentProps<typeof TotpLoginApiProvider>['api']

// La garde de route lit /me : ce lecteur tient la requête active, pour qu'une relecture parte vraiment.
function SessionReader() {
  useCurrentAccount()
  return null
}

/** L'écran tient le mode secours (ADR 0055, décision 14). */
function PanelHarness() {
  const [recovery, setRecovery] = useState(false)
  return <TotpLoginPanel recovery={recovery} onRecoveryChange={setRecovery} />
}

async function renderPanel(verify: ITotpLoginApi['verify']) {
  const sent: string[] = []
  let meCalls = 0
  const api: ITotpLoginApi = {
    verify: (code) => {
      sent.push(code)
      return verify(code)
    },
  }
  const session: ISessionApi = {
    me: () => {
      meCalls += 1
      return Promise.resolve(null)
    },
    reloadCsrf: () => Promise.resolve(),
  }
  const screen = await render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SessionApiProvider api={session}>
        <TotpLoginApiProvider api={api}>
          <SessionReader />
          <PanelHarness />
        </TotpLoginApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>,
  )
  return { screen, sent, meCalls: () => meCalls }
}

async function typeCode(code: string) {
  await userEvent.keyboard(code)
}

describe('features/totp-login : Verification-2FA', () => {
  it('AUTH-24 : les textes de la maquette, six cases et le code de l’application rempli par le système', async () => {
    const { screen } = await renderPanel(() => Promise.resolve())

    await expect
      .element(screen.getByRole('group', { name: 'Code d’authentification' }))
      .toBeVisible()
    await expect
      .element(screen.getByLabelText('Code d’authentification — 1/6'))
      .toHaveAttribute('autocomplete', 'one-time-code')
    await expect.element(screen.getByRole('button', { name: 'Vérifier' })).toBeDisabled()
    await expect
      .element(screen.getByRole('button', { name: 'Utiliser un code de secours' }))
      .toBeVisible()
    await expect.element(screen.getByText('XXXX-XXXX-XXXX-XXXX')).toBeVisible()
    await expect.element(screen.getByText(/et ne servent qu’une fois chacun\./)).toBeVisible()
  })

  it('AUTH-24 : un code valide part, puis /me est relu (la garde mène à l’accueil)', async () => {
    const { screen, sent, meCalls } = await renderPanel(() => Promise.resolve())
    await screen.getByLabelText('Code d’authentification — 1/6').click()
    await typeCode('503271')
    const before = meCalls()

    await screen.getByRole('button', { name: 'Vérifier' }).click()

    await expect.poll(() => sent).toEqual(['503271'])
    await expect.poll(meCalls).toBeGreaterThan(before)
  })

  it('AUTH-42 : INVALID_CODE annonce « Code incorrect. » et vide les cases', async () => {
    const { screen } = await renderPanel(() => Promise.reject(new ApiError(422, 'INVALID_CODE')))
    await screen.getByLabelText('Code d’authentification — 1/6').click()
    await typeCode('000000')

    await screen.getByRole('button', { name: 'Vérifier' }).click()

    await expect.element(screen.getByRole('alert')).toHaveTextContent('Code incorrect.')
    await expect.element(screen.getByLabelText('Code d’authentification — 1/6')).toHaveValue('')
  })

  it('AUTH-42 : 429 affiche « Trop de tentatives » et bloque la saisie', async () => {
    const { screen } = await renderPanel(() =>
      Promise.reject(new ApiError(429, 'RATE_LIMITED', { retryAfterSeconds: 240 })),
    )
    await screen.getByLabelText('Code d’authentification — 1/6').click()
    await typeCode('123456')

    await screen.getByRole('button', { name: 'Vérifier' }).click()

    await expect.element(screen.getByRole('alert')).toMatchTextContent('Trop de tentatives')
    await expect.element(screen.getByRole('button', { name: 'Vérifier' })).toBeDisabled()
  })

  it('AUTH-43 : « Utiliser un code de secours » ouvre un champ ; la saisie part normalisée', async () => {
    const { screen, sent } = await renderPanel(() => Promise.resolve())

    await screen.getByRole('button', { name: 'Utiliser un code de secours' }).click()
    const field = screen.getByLabelText('Code de secours')
    await expect.element(field).toHaveFocus()
    await expect.element(field).toHaveAttribute('placeholder', 'XXXX-XXXX-XXXX-XXXX')
    await typeCode('abcd efgh ijkl mnop')
    await expect.element(field).toHaveValue('ABCD-EFGH-IJKL-MNOP')
    await screen.getByRole('button', { name: 'Vérifier' }).click()

    await expect.poll(() => sent).toEqual(['ABCD-EFGH-IJKL-MNOP'])
  })
})
