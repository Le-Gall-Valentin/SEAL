import { useMessages } from '@/shared/i18n'
import { DialogBody, DialogFooter, ModalDialog } from '@/shared/ui'
import { totpSetupMessages } from '../i18n'
import { type ReauthRequired, useRecoveryCodesRenewal } from '../model/useTotpActions'
import { RecoveryCodes } from './RecoveryCodes'
import { FailureView } from './TotpEnableDialog'

interface RecoveryCodesDialogProps {
  readonly onClose: () => void
  readonly onReauthRequired: ReauthRequired
}

/**
 * AUTH-43, ADR 0055 (décision 6) : « Les anciens codes ne fonctionneront plus. », puis l'étape 2 de Dialogue-2FA avec
 * les nouveaux codes, montrés une seule fois.
 */
export function RecoveryCodesDialog({ onClose, onReauthRequired }: RecoveryCodesDialogProps) {
  const t = useMessages(totpSetupMessages)
  const dialog = useRecoveryCodesRenewal(onReauthRequired)
  const codes = dialog.recoveryCodes
  return (
    <ModalDialog
      open
      onClose={onClose}
      closable={!dialog.pending}
      title={t('codesTitle')}
      stepKey={codes === undefined ? 1 : 2}
    >
      {codes === undefined ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            dialog.renew()
          }}
        >
          <DialogBody>
            {dialog.failure !== null && <FailureView failure={dialog.failure} />}
            <p className="m-0 text-[14.5px] leading-[1.45] text-ink-2">{t('regenerateText')}</p>
          </DialogBody>
          <DialogFooter
            onCancel={onClose}
            cancelable={!dialog.pending}
            submitLabel={t('regenerate')}
            canSubmit={!dialog.pending}
          />
        </form>
      ) : (
        <>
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
        </>
      )}
    </ModalDialog>
  )
}
