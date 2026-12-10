import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ComponentProps, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { type ISessionApi, SessionApiProvider, useCurrentAccount } from '@/entities/session'
import { ApiError, NetworkError } from '@/shared/lib'
import { TotpSetupApiProvider } from '../model/totpSetupApiPort'
import { RecoveryCodesDialog } from './RecoveryCodesDialog'
import { TotpDisableDialog } from './TotpDisableDialog'
import { TotpEnableDialog } from './TotpEnableDialog'

type ITotpSetupApi = ComponentProps<typeof TotpSetupApiProvider>['api']

const SECRET = 'KQ7MX3PA2LVDR6WNT5HEY4JCZB2SGU7F'
const CODES = [
  '7KQ2-M9TD-4XPA-H3RV',
  'P4XW-2HCN-8ZJE-T6MB',
  'B8RJ-6VYE-Q2NK-5DWC',
  'Z3GM-Q7FA-9KXT-R4HP',
  'H6TP-4KDS-W8BY-2ENJ',
  'N2CV-8WQB-5TGR-M7XA',
  'E9GX-3RMJ-6PHD-Z4KW',
  'Y5DK-2PTH-7NCQ-B3VS',
  'W7SA-6ZNK-2XRE-9GMD',
  'C4FH-9JQW-3BTY-8PKN',
]

function unexpected(): never {
  throw new Error('non attendu')
}

const API: ITotpSetupApi = {
  setup: () =>
    Promise.resolve({
      secret: SECRET,
      uri: `otpauth://totp/SEAL:valentin?secret=${SECRET}&issuer=SEAL&algorithm=SHA1&digits=6&period=30`,
    }),
  enable: () => Promise.resolve(CODES),
  disable: () => Promise.resolve(),
  regenerateRecoveryCodes: () => Promise.resolve(CODES),
}

function SessionReader() {
  useCurrentAccount()
  return null
}

type Which = 'enable' | 'disable' | 'codes'

function Harness({
  which,
  onReauthRequired,
}: {
  readonly which: Which
  readonly onReauthRequired: (retry: () => void) => void
}) {
  const [open, setOpen] = useState(true)
  const close = () => {
    setOpen(false)
  }
  if (!open) {
    return <p>Dialogue fermé</p>
  }
  switch (which) {
    case 'enable':
      return <TotpEnableDialog onClose={close} onReauthRequired={onReauthRequired} />
    case 'disable':
      return <TotpDisableDialog onClose={close} onReauthRequired={onReauthRequired} />
    case 'codes':
      return <RecoveryCodesDialog onClose={close} onReauthRequired={onReauthRequired} />
  }
}

async function renderDialog(which: Which, api: Partial<ITotpSetupApi> = {}) {
  const calls: string[] = []
  const retries: (() => void)[] = []
  const merged: ITotpSetupApi = {
    setup: () => {
      calls.push('setup')
      return (api.setup ?? API.setup)()
    },
    enable: (code) => {
      calls.push(`enable ${code}`)
      return (api.enable ?? API.enable)(code)
    },
    disable: (code) => {
      calls.push(`disable ${code}`)
      return (api.disable ?? API.disable)(code)
    },
    regenerateRecoveryCodes: () => {
      calls.push('regenerate')
      return (api.regenerateRecoveryCodes ?? API.regenerateRecoveryCodes)()
    },
  }
  let meCalls = 0
  const session: ISessionApi = {
    me: () => {
      meCalls += 1
      return Promise.resolve(null)
    },
    reloadCsrf: unexpected,
  }
  const screen = await render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SessionApiProvider api={session}>
        <TotpSetupApiProvider api={merged}>
          <SessionReader />
          <Harness
            which={which}
            onReauthRequired={(retry) => {
              retries.push(retry)
            }}
          />
        </TotpSetupApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>,
  )
  return { screen, calls, retries, meCalls: () => meCalls }
}

describe('features/totp-setup : Dialogue-2FA', () => {
  it('AUTH-40 : QR de l’URI rendu en SVG, clé en deux lignes de quatre groupes', async () => {
    const { screen } = await renderDialog('enable')

    await expect.element(screen.getByText('Étape 1 sur 2')).toBeVisible()
    await expect
      .element(screen.getByRole('heading', { name: 'Activer la double authentification' }))
      .toBeVisible()
    const qr = screen.getByRole('img', { name: 'Code QR de configuration' })
    await expect.element(qr).toBeVisible()
    expect(qr.element().tagName.toLowerCase()).toBe('svg')
    expect(qr.element().getAttribute('style')).toBeNull()
    // Maquette Dialogue-2FA, ADR 0055 (décision 14) : fond blanc dans les deux thèmes, zone de silence de 2 modules.
    const frame = qr.element().parentElement
    expect(frame && getComputedStyle(frame).backgroundColor).toBe('rgb(255, 255, 255)')
    const modules = qr.element().querySelector('path:last-of-type')
    expect(modules?.getAttribute('d')).toMatch(/^M2 2/)
    // Maquette Dialogue-2FA : modules en #1B1F14, fixes dans les deux thèmes comme le fond.
    expect(modules && getComputedStyle(modules).fill).toBe('rgb(27, 31, 20)')
    await expect.element(screen.getByText('KQ7M X3PA 2LVD R6WN')).toBeVisible()
    await expect.element(screen.getByText('T5HE Y4JC ZB2S GU7F')).toBeVisible()
    await expect.element(screen.getByText('TOTP · 6 chiffres · 30 s')).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Vérifier et activer' })).toBeDisabled()
  })

  it('AUTH-40, WCAG 2.4.3 : le code QR reçu, le focus va à la première case du code', async () => {
    const { screen } = await renderDialog('enable')

    await expect
      .element(screen.getByRole('img', { name: 'Code QR de configuration' }))
      .toBeVisible()
    await expect.element(screen.getByLabelText('Chiffre 1 sur 6')).toHaveFocus()
  })

  it('AUTH-43, AUTH-44 : le code active, puis les 10 codes s’affichent ; fermés, ils ne sont plus dans le DOM', async () => {
    const { screen, calls } = await renderDialog('enable')
    await screen.getByLabelText('Chiffre 1 sur 6').click()
    await userEvent.keyboard('482915')
    await screen.getByRole('button', { name: 'Vérifier et activer' }).click()

    await expect.element(screen.getByText('Étape 2 sur 2')).toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Double authentification activée.')
    await expect.element(screen.getByRole('list', { name: 'Codes de secours' })).toBeVisible()
    await expect.element(screen.getByText('C4FH-9JQW-3BTY-8PKN')).toBeVisible()
    expect(calls).toEqual(['setup', 'enable 482915'])
    // WCAG 2.4.3 : le bouton « Vérifier et activer » a disparu ; le focus revient à la fenêtre.
    await expect.element(screen.getByRole('dialog')).toHaveFocus()

    await screen.getByRole('button', { name: 'J’ai enregistré mes codes' }).click()

    await expect.element(screen.getByText('Dialogue fermé')).toBeVisible()
    expect(document.body.textContent).not.toContain('7KQ2-M9TD-4XPA-H3RV')
    expect(document.body.textContent).not.toContain('KQ7M')
  })

  it('AUTH-44 : un code faux annonce « Code incorrect. » et vide les cases', async () => {
    const { screen } = await renderDialog('enable', {
      enable: () => Promise.reject(new ApiError(422, 'INVALID_CODE')),
    })
    await screen.getByLabelText('Chiffre 1 sur 6').click()
    await userEvent.keyboard('000000')
    await screen.getByRole('button', { name: 'Vérifier et activer' }).click()

    await expect.element(screen.getByRole('alert')).toHaveTextContent('Code incorrect.')
    await expect.element(screen.getByLabelText('Chiffre 1 sur 6')).toHaveValue('')
  })

  it('ADR 0055 (décision 14) : un QR expiré relance le setup, vide les cases et demande de scanner le nouveau', async () => {
    const NEW_SECRET = 'MZXW6YTBOI2DMNRQGQ3TKMBZHA4DCMJS'
    let secret = SECRET
    const { screen, calls } = await renderDialog('enable', {
      setup: () =>
        Promise.resolve({
          secret,
          uri: `otpauth://totp/SEAL:valentin?secret=${secret}&issuer=SEAL&algorithm=SHA1&digits=6&period=30`,
        }),
      enable: () => {
        secret = NEW_SECRET
        return Promise.reject(new ApiError(422, 'CODE_EXPIRED'))
      },
    })
    await screen.getByLabelText('Chiffre 1 sur 6').click()
    await userEvent.keyboard('123456')
    await screen.getByRole('button', { name: 'Vérifier et activer' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Ce code QR a expiré : scannez le nouveau.')
    await expect.element(screen.getByText('MZXW 6YTB OI2D MNRQ')).toBeVisible()
    await expect.element(screen.getByLabelText('Chiffre 1 sur 6')).toHaveValue('')
    expect(calls).toEqual(['setup', 'enable 123456', 'setup'])
  })

  it('AUTH-55 : hors du mode sudo, setup demande la ré-authentification puis rejoue', async () => {
    let refused = true
    const { calls, retries } = await renderDialog('enable', {
      setup: () => {
        if (refused) {
          refused = false
          return Promise.reject(new ApiError(403, 'REAUTH_REQUIRED'))
        }
        return API.setup()
      },
    })

    await expect.poll(() => retries.length).toBe(1)
    retries[0]?.()
    await expect.poll(() => calls).toEqual(['setup', 'setup'])
  })

  it('AUTH-44 : désactivation par un code de secours', async () => {
    const { screen, calls } = await renderDialog('disable')

    await expect
      .element(screen.getByRole('heading', { name: 'Désactiver la double authentification ?' }))
      .toBeVisible()
    await screen
      .getByLabelText('Code de l’application ou code de secours')
      .fill('7KQ2-M9TD-4XPA-H3RV')
    await screen.getByRole('button', { name: 'Désactiver' }).click()

    await expect.element(screen.getByText('Dialogue fermé')).toBeVisible()
    expect(calls).toEqual(['disable 7KQ2-M9TD-4XPA-H3RV'])
  })

  it('AUTH-43 : régénération confirmée, les nouveaux codes affichés une fois', async () => {
    const { screen, calls, meCalls } = await renderDialog('codes')

    await expect
      .element(screen.getByText('Les anciens codes ne fonctionneront plus.'))
      .toBeVisible()
    expect(calls).toEqual([])
    await expect.poll(meCalls).toBe(1)
    await screen.getByRole('button', { name: 'Régénérer' }).click()

    await expect.element(screen.getByText('C4FH-9JQW-3BTY-8PKN')).toBeVisible()
    expect(calls).toEqual(['regenerate'])
    // WCAG 2.4.3 : « Régénérer » a disparu ; le focus revient à la fenêtre.
    await expect.element(screen.getByRole('dialog')).toHaveFocus()
    // ADR 0055 (décision 14) : /me est relu, la pastille repasse à 10 codes.
    await expect.poll(meCalls).toBe(2)
  })

  describe('cas d’erreur', () => {
    it('SEC-10 : un 429 à l’activation annonce « Trop de tentatives » et bloque les cases', async () => {
      const { screen } = await renderDialog('enable', {
        enable: () => Promise.reject(new ApiError(429, 'RATE_LIMITED', { retryAfterSeconds: 300 })),
      })
      await screen.getByLabelText('Chiffre 1 sur 6').click()
      await userEvent.keyboard('482915')
      await screen.getByRole('button', { name: 'Vérifier et activer' }).click()

      await expect.element(screen.getByText('Trop de tentatives')).toBeVisible()
      await expect.element(screen.getByLabelText('Chiffre 1 sur 6')).toBeDisabled()
    })

    it('A10 : un setup en échec réseau l’annonce ; rien ne s’active', async () => {
      const { screen } = await renderDialog('enable', {
        setup: () => Promise.reject(new NetworkError()),
      })

      await expect
        .element(screen.getByText('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
        .toBeVisible()
      expect(screen.getByRole('img', { name: 'Code QR de configuration' }).elements()).toHaveLength(
        0,
      )
      await expect
        .element(screen.getByRole('button', { name: 'Vérifier et activer' }))
        .toBeDisabled()
    })

    it('AUTH-44 : un code refusé à la désactivation annonce « Code incorrect. » ; le dialogue reste', async () => {
      const { screen } = await renderDialog('disable', {
        disable: () => Promise.reject(new ApiError(422, 'INVALID_CODE')),
      })
      await screen.getByLabelText('Code de l’application ou code de secours').fill('000000')
      await screen.getByRole('button', { name: 'Désactiver' }).click()

      await expect.element(screen.getByRole('alert')).toHaveTextContent('Code incorrect.')
      await expect
        .element(screen.getByRole('heading', { name: 'Désactiver la double authentification ?' }))
        .toBeVisible()
    })

    it('AUTH-55 : hors du mode sudo, la désactivation demande la ré-authentification puis rejoue le même code', async () => {
      let refused = true
      const { screen, calls, retries } = await renderDialog('disable', {
        disable: () => {
          if (refused) {
            refused = false
            return Promise.reject(new ApiError(403, 'REAUTH_REQUIRED'))
          }
          return Promise.resolve()
        },
      })
      await screen.getByLabelText('Code de l’application ou code de secours').fill('482915')
      await screen.getByRole('button', { name: 'Désactiver' }).click()

      await expect.poll(() => retries.length).toBe(1)
      expect(screen.getByRole('alert').elements()).toHaveLength(0)
      retries[0]?.()

      await expect.element(screen.getByText('Dialogue fermé')).toBeVisible()
      expect(calls).toEqual(['disable 482915', 'disable 482915'])
    })

    it('AUTH-55 : hors du mode sudo, la régénération demande la ré-authentification puis rejoue', async () => {
      let refused = true
      const { screen, calls, retries } = await renderDialog('codes', {
        regenerateRecoveryCodes: () => {
          if (refused) {
            refused = false
            return Promise.reject(new ApiError(403, 'REAUTH_REQUIRED'))
          }
          return API.regenerateRecoveryCodes()
        },
      })
      await screen.getByRole('button', { name: 'Régénérer' }).click()

      await expect.poll(() => retries.length).toBe(1)
      retries[0]?.()

      await expect.element(screen.getByText('C4FH-9JQW-3BTY-8PKN')).toBeVisible()
      expect(calls).toEqual(['regenerate', 'regenerate'])
    })
  })
})
