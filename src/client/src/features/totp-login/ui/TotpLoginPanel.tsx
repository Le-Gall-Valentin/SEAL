import { useEffect, useRef } from 'react'
import { useMessages } from '@/shared/i18n'
import { Alert, CodeInput, FormAlert, KeyIcon, PrimaryButton } from '@/shared/ui'
import { totpLoginMessages } from '../i18n'
import { type TotpLoginFailure, useTotpLogin } from '../model/useTotpLogin'

function FailureView({ failure }: { readonly failure: TotpLoginFailure }) {
  const t = useMessages(totpLoginMessages)
  return failure.kind === 'invalid-code' ? (
    <Alert variant="error">{t('invalidCode')}</Alert>
  ) : (
    <FormAlert failure={failure} />
  )
}

interface TotpLoginPanelProps {
  /** Mode secours, tenu par l'écran dont la consigne en dépend (ADR 0055, décision 14). */
  readonly recovery: boolean
  readonly onRecoveryChange: (recovery: boolean) => void
}

/** AUTH-24, AUTH-43 : Verification-2FA, code de l'application ou code de secours. */
export function TotpLoginPanel({ recovery, onRecoveryChange }: TotpLoginPanelProps) {
  const t = useMessages(totpLoginMessages)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const recoveryField = useRef<HTMLInputElement>(null)
  const panel = useTotpLogin(recovery, onRecoveryChange, (recovery) => {
    if (recovery) {
      recoveryField.current?.focus()
    } else {
      boxes.current[0]?.focus()
    }
  })
  // Le focus suit le mode : le champ du code de secours, ou la première case (ADR 0055, décision 14).
  const shownRecovery = useRef(panel.recovery)
  useEffect(() => {
    if (panel.recovery) {
      recoveryField.current?.focus()
    } else if (shownRecovery.current) {
      boxes.current[0]?.focus()
    }
    shownRecovery.current = panel.recovery
  }, [panel.recovery])
  return (
    <>
      {panel.failure !== null && <FailureView failure={panel.failure} />}
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          panel.verify()
        }}
      >
        {panel.recovery ? (
          <input
            ref={recoveryField}
            aria-label={t('recoveryCode')}
            placeholder={t('recoveryFormat')}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={panel.locked}
            value={panel.recoveryCode}
            onChange={(event) => {
              panel.setRecoveryCode(event.target.value)
            }}
            className="h-14 rounded-[10px] bg-surface px-4 text-center font-mono text-[20px] font-medium text-ink inset-ring inset-ring-line-strong outline-none placeholder:text-ink-3 focus:ring-3 focus:inset-ring-[1.5px] focus:ring-focus-glow focus:inset-ring-accent disabled:bg-sunken disabled:text-ink-3"
          />
        ) : (
          <CodeInput
            label={t('code')}
            boxLabel={(index) => t('codeBox', { index })}
            cells={panel.cells}
            onChange={panel.setCells}
            disabled={panel.locked}
            boxes={boxes}
          />
        )}
        <PrimaryButton disabled={!panel.canVerify}>{t('submit')}</PrimaryButton>
      </form>
      {panel.recovery ? (
        <button
          type="button"
          className="-ml-3 inline-flex min-h-11 items-center gap-2 self-start rounded-[10px] px-3 font-sans text-[14px] font-semibold text-accent-text"
          onClick={panel.chooseApp}
        >
          {t('useApp')}
        </button>
      ) : (
        <button
          type="button"
          className="-ml-3 inline-flex min-h-11 items-center gap-2 self-start rounded-[10px] px-3 font-sans text-[14px] font-semibold text-accent-text"
          onClick={panel.chooseRecovery}
        >
          <KeyIcon />
          {t('useRecovery')}
        </button>
      )}
      <p className="m-0 text-[13px] leading-[1.4] text-ink-3">
        {t('recoveryHintStart')} <span className="font-mono text-ink-2">{t('recoveryFormat')}</span>{' '}
        {t('recoveryHintEnd')}
      </p>
    </>
  )
}
