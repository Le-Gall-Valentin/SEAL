import { useMessages } from '@/shared/i18n'
import { DialogBody, DialogFooter, ModalDialog, TextField } from '@/shared/ui'
import { totpSetupMessages } from '../i18n'
import { type ReauthRequired, useTotpDisable } from '../model/useTotpActions'
import { FailureView } from './TotpEnableDialog'

interface TotpDisableDialogProps {
  readonly onClose: () => void
  readonly onReauthRequired: ReauthRequired
}

/**
 * AUTH-44, ADR 0055 (décision 6) : « Désactiver la double authentification ? », en mode sudo, par un code de
 * l'application ou un code de secours.
 */
export function TotpDisableDialog({ onClose, onReauthRequired }: TotpDisableDialogProps) {
  const t = useMessages(totpSetupMessages)
  const dialog = useTotpDisable(onReauthRequired, onClose)
  return (
    <ModalDialog open onClose={onClose} closable={!dialog.pending} title={t('disableTitle')}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          dialog.disable()
        }}
      >
        <DialogBody>
          {dialog.failure !== null && <FailureView failure={dialog.failure} />}
          <TextField
            label={t('disableCode')}
            autoComplete="one-time-code"
            maxLength={64}
            value={dialog.code}
            onChange={dialog.setCode}
            disabled={dialog.locked}
          />
        </DialogBody>
        <DialogFooter
          onCancel={onClose}
          cancelable={!dialog.pending}
          submitLabel={t('disable')}
          canSubmit={dialog.canDisable}
        />
      </form>
    </ModalDialog>
  )
}
