import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useRef } from 'react'
import { useMessages } from '@/shared/i18n'
import { Alert, CodeInput, CopyIcon, FormAlert, ModalDialog } from '@/shared/ui'
import { totpSetupMessages } from '../i18n'
import { secretLines } from '../model/secretGroups'
import type { TotpFailure } from '../model/totpFailure'
import { type ReauthRequired, useTotpEnable } from '../model/useTotpActions'
import { ShieldCheckIcon } from './icons'
import { RecoveryCodes } from './RecoveryCodes'

/** Correction d'erreur moyenne : assez pour un écran photographié, sans grossir le code. */
const QR_LEVEL = 'M'

interface TotpEnableDialogProps {
  readonly onClose: () => void
  readonly onReauthRequired: ReauthRequired
}

export function FailureView({ failure }: { readonly failure: TotpFailure }) {
  const t = useMessages(totpSetupMessages)
  switch (failure.kind) {
    case 'invalid-code':
      return <Alert variant="error">{t('invalidCode')}</Alert>
    case 'qr-expired':
      return <Alert variant="error">{t('qrExpired')}</Alert>
    case 'reauth-required':
      return null
    case 'rate-limited':
    case 'network':
    case 'unexpected':
      return <FormAlert failure={failure} />
  }
}

/**
 * AUTH-40, AUTH-43, AUTH-44, Dialogue-2FA : étape 1, code QR de l'URI, clé en groupes de 4 et code de l'application ;
 * étape 2, les 10 codes de secours, montrés une seule fois. Fermer le dialogue oublie secret et codes.
 */
export function TotpEnableDialog({ onClose, onReauthRequired }: TotpEnableDialogProps) {
  const t = useMessages(totpSetupMessages)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const dialog = useTotpEnable(onReauthRequired, () => {
    boxes.current[0]?.focus()
  })
  // WCAG 2.4.3 : les cases restent désactivées jusqu'au code QR ; reçu, le focus quitte « Fermer » pour la première.
  const ready = dialog.enrollment !== undefined
  useEffect(() => {
    if (ready) {
      boxes.current[0]?.focus()
    }
  }, [ready])
  const codes = dialog.recoveryCodes
  if (codes !== undefined) {
    return (
      <ModalDialog
        open
        onClose={onClose}
        closable
        title={t('codesTitle')}
        eyebrow={t('step2')}
        stepKey={2}
      >
        <div className="flex flex-col gap-4 px-6 pb-5.5">
          <RecoveryCodes codes={codes} />
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-6 pt-4 pb-5">
          <button
            type="button"
            className="h-11 rounded-[10px] bg-accent px-4 text-[14.5px] font-semibold text-on-accent"
            onClick={onClose}
          >
            {t('saved')}
          </button>
        </div>
      </ModalDialog>
    )
  }
  const enrollment = dialog.enrollment
  return (
    <ModalDialog
      open
      onClose={onClose}
      closable={!dialog.pending}
      title={t('enableTitle')}
      eyebrow={t('step1')}
      stepKey={1}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          dialog.enable()
        }}
      >
        <div className="flex flex-col gap-4.5 px-6 pb-5.5">
          {dialog.setupFailure !== null && <FailureView failure={dialog.setupFailure} />}
          {dialog.failure !== null && <FailureView failure={dialog.failure} />}
          <p className="m-0 text-[14.5px] leading-[1.45] text-ink-2">{t('scan')}</p>
          {enrollment !== undefined && (
            <div className="flex flex-wrap items-center gap-5">
              <div className="size-42 flex-none rounded-[14px] bg-qr-bg p-2 inset-ring inset-ring-line-strong">
                <QRCodeSVG
                  value={enrollment.uri}
                  size={152}
                  marginSize={2}
                  level={QR_LEVEL}
                  className="[&_path:last-of-type]:fill-qr-fg"
                  role="img"
                  aria-label={t('qr')}
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="text-[13px] text-ink-3">{t('orKey')}</span>
                <span
                  aria-label={t('keyLabel', { key: secretLines(enrollment.secret).join(' ') })}
                  className="flex flex-col font-mono text-[15px] leading-[1.55] tracking-[0.04em] text-ink"
                >
                  {secretLines(enrollment.secret).map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </span>
                <button
                  type="button"
                  className="-ml-2.5 inline-flex min-h-11 items-center gap-1.5 self-start rounded-[8px] px-2.5 text-[14px] font-semibold text-accent-text"
                  onClick={() => {
                    // A10 : un refus du presse-papiers ne change rien à l'écran.
                    void navigator.clipboard.writeText(enrollment.secret).catch(() => undefined)
                  }}
                >
                  <CopyIcon size={17} />
                  {t('copyKey')}
                </button>
                <span className="font-mono text-[11.5px] text-ink-3">{t('parameters')}</span>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-ink-2">{t('code')}</span>
            <CodeInput
              label={t('code')}
              boxLabel={(index) => t('codeBox', { index })}
              cells={dialog.cells}
              onChange={dialog.setCells}
              disabled={dialog.locked || enrollment === undefined}
              boxes={boxes}
            />
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 pt-4 pb-5">
          <button
            type="button"
            disabled={dialog.pending}
            className="h-11 rounded-[10px] bg-surface px-4 text-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong disabled:opacity-55"
            onClick={onClose}
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={!dialog.canEnable}
            className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent pr-4 pl-3 text-[14.5px] font-semibold text-on-accent disabled:opacity-55"
          >
            <ShieldCheckIcon />
            {t('verifyAndEnable')}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
