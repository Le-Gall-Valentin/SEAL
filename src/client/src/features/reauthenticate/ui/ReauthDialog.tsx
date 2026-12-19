import { useEffect, useId, useRef } from 'react'
import { OrSeparator, ProviderLinks } from '@/entities/oauth-provider'
import { PASSWORD_INPUT_MAX_LENGTH } from '@/entities/password'
import { useMessages } from '@/shared/i18n'
import {
  Alert,
  DialogBody,
  DialogFooter,
  FailureAlert,
  FormAlert,
  ModalDialog,
  PasswordField,
  TextField,
} from '@/shared/ui'
import { reauthMessages } from '../i18n'
import type { ReauthReturnError } from '../model/oauthReturn'
import { useReauthentication } from '../model/useReauthentication'
import { useReauthMethods } from '../model/useReauthMethods'

interface ReauthDialogProps {
  readonly open: boolean
  /** Mot de passe accepté : l'écran ferme le dialogue et relance l'action. */
  readonly onReauthenticated: () => void
  readonly onCancel: () => void
  /** `unlock` : la confirmation lève le verrou de l'écran (ADR 0056, décision 17), d'où d'autres textes. */
  readonly purpose?: 'action' | 'unlock'
  /** Départ vers un fournisseur, avant la navigation. */
  readonly onProviderFollow?: () => void
}

/**
 * AUTH-55, ADR 0034 et 0035 : « Confirmez votre identité ». Le mot de passe si le compte en a un ; un bouton par
 * fournisseur lié et configuré, qui part chez lui (navigation de premier niveau, ADR 0032, point 3) et revient sur
 * /parametres, le mode sudo ouvert : rien n'est gardé dans le navigateur pour rouvrir l'action (ADR 0012, point 2).
 * Tant que les méthodes du compte ne sont pas lues, rien n'est proposé. Un compte au TOTP actif peut confirmer par le
 * code de son application (ADR 0055, décision 14).
 */
export function ReauthDialog({
  open,
  onReauthenticated,
  onCancel,
  purpose = 'action',
  onProviderFollow,
}: ReauthDialogProps) {
  const t = useMessages(reauthMessages)
  const descriptionId = useId()
  const methods = useReauthMethods(open)
  const reauth = useReauthentication(onReauthenticated)
  const { passwordSet, providers, totp } = methods
  const unlocking = purpose === 'unlock'
  // AUTH-55, ADR 0055 (décision 14) : sans mot de passe, le code de l'application est la seule saisie possible.
  const byCode = totp && (reauth.mode === 'totp' || !passwordSet)
  // WCAG 2.4.3 : à chaque bascule entre mot de passe et code, le focus va au champ affiché (l'ouverture, elle, le
  // place par ModalDialog).
  const form = useRef<HTMLFormElement>(null)
  const shownMode = useRef(reauth.mode)
  useEffect(() => {
    if (shownMode.current !== reauth.mode) {
      shownMode.current = reauth.mode
      form.current?.querySelector<HTMLInputElement>('input:not([disabled]):not([hidden])')?.focus()
    }
  }, [reauth.mode])
  const cancel = () => {
    reauth.clear()
    onCancel()
  }
  return (
    <ModalDialog
      open={open}
      onClose={cancel}
      closable={!reauth.pending}
      title={t('title')}
      subtitle={unlocking ? t('lockSubtitle') : t('subtitle')}
      describedBy={methods.loaded ? descriptionId : undefined}
    >
      <form
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          reauth.submit()
        }}
      >
        <DialogBody>
          {methods.failed && <FailureAlert failure={{ kind: 'unexpected' }} />}
          {methods.loaded && (
            <p id={descriptionId} className="m-0 fs-[14.5px] leading-[1.45] text-ink-2">
              {byCode
                ? t(unlocking ? 'lockTotpIntro' : 'totpIntro')
                : passwordSet
                  ? t(unlocking ? 'lockPasswordIntro' : 'passwordIntro')
                  : t(unlocking ? 'lockProviderIntro' : 'providerIntro')}
            </p>
          )}
          {reauth.failure !== null &&
            reauth.failure.kind !== 'invalid-password' &&
            reauth.failure.kind !== 'invalid-code' && <FormAlert failure={reauth.failure} />}
          {byCode && (
            <TextField
              label={t('code')}
              autoComplete="one-time-code"
              maxLength={reauth.codeMaxLength}
              value={reauth.code}
              onChange={reauth.setCode}
              disabled={reauth.locked}
              error={reauth.failure?.kind === 'invalid-code' ? t('invalidCode') : null}
            />
          )}
          {passwordSet && !byCode && (
            // Constat 18 de l'audit fonctionnel : l'identifiant caché lie le mot de passe à son compte.
            <input type="text" hidden readOnly autoComplete="username" value={methods.username} />
          )}
          {passwordSet && !byCode && (
            <PasswordField
              label={t('password')}
              autoComplete="current-password"
              maxLength={PASSWORD_INPUT_MAX_LENGTH}
              value={reauth.password}
              onChange={reauth.setPassword}
              disabled={reauth.locked}
              error={reauth.failure?.kind === 'invalid-password' ? t('invalidPassword') : null}
            />
          )}
          {totp && passwordSet && (
            <button
              type="button"
              className="-ml-3 inline-flex min-h-11 items-center self-start rounded-[10px] px-3 font-sans fs-[14px] font-semibold text-accent-text"
              onClick={byCode ? reauth.choosePassword : reauth.chooseTotp}
            >
              {byCode ? t('usePassword') : t('useTotp')}
            </button>
          )}
          {(passwordSet || byCode) && providers.length > 0 && <OrSeparator />}
          {providers.length > 0 && (
            <ProviderLinks providers={providers} onFollow={onProviderFollow} />
          )}
        </DialogBody>
        <DialogFooter
          onCancel={cancel}
          cancelable={!reauth.pending}
          submitLabel={passwordSet || byCode ? t('submit') : undefined}
          canSubmit={reauth.canSubmit}
        />
      </form>
    </ModalDialog>
  )
}

/** Refus d'un retour OAuth vers les paramètres (ADR 0034, point 2), comme les alertes de Connexion (ADR 0033). */
export function ReauthReturnAlert({ error }: { readonly error: ReauthReturnError }) {
  const t = useMessages(reauthMessages)
  switch (error) {
    case 'RATE_LIMITED':
      return (
        <Alert variant="rate-limited" title={t('rateLimitedTitle')}>
          {t('rateLimitedBody')}
        </Alert>
      )
    case 'OAUTH_ALREADY_LINKED':
      return <Alert variant="error">{t('alreadyLinked')}</Alert>
    case 'REQUEST_REJECTED':
      return <Alert variant="error">{t('rejected')}</Alert>
  }
}
