import { CompositionNote, NewPasswordFields, PASSWORD_INPUT_MAX_LENGTH } from '@/entities/password'
import type { Account } from '@/entities/session'
import { useMessages } from '@/shared/i18n'
import {
  DialogBody,
  DialogFooter,
  FormAlert,
  HiddenUsernameField,
  ModalDialog,
  PasswordField,
  Switch,
} from '@/shared/ui'
import { passwordChangeMessages } from '../i18n'
import { usePasswordChange } from '../model/usePasswordChange'

interface ChangePasswordDialogProps {
  readonly open: boolean
  readonly account: Account
  readonly onChanged: () => void
  readonly onCancel: () => void
  /** ACC-04, ADR 0055 : compte sans mot de passe ; ni mot de passe actuel, ni « Déconnecter mes autres sessions ». */
  readonly define?: { readonly onReauthRequired: (retry: () => void) => void } | null
}

/** ACC-01 : « Changer le mot de passe », dialogue validé par Valentin (ADR 0035, point 1). */
export function ChangePasswordDialog({
  open,
  account,
  onChanged,
  onCancel,
  define = null,
}: ChangePasswordDialogProps) {
  const t = useMessages(passwordChangeMessages)
  const form = usePasswordChange(account, onChanged, define)
  const cancel = () => {
    form.clear()
    onCancel()
  }
  return (
    <ModalDialog
      open={open}
      onClose={cancel}
      closable={!form.pending}
      title={define === null ? t('dialogTitle') : t('define')}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          form.submit()
        }}
      >
        <DialogBody>
          {/* ADR 0062 (décision 6) : le gestionnaire de mots de passe met à jour l'entrée de ce compte. */}
          <HiddenUsernameField username={account.username} />
          <FormAlert failure={form.formFailure} />
          {define === null && (
            <PasswordField
              label={t('current')}
              autoComplete="current-password"
              maxLength={PASSWORD_INPUT_MAX_LENGTH}
              value={form.current}
              onChange={form.setCurrent}
              disabled={form.locked}
              error={form.currentRefused ? t('invalidCurrent') : null}
            />
          )}
          <NewPasswordFields
            passwordLabel={t('next')}
            password={form.next}
            confirm={form.confirm}
            onPasswordChange={form.setNext}
            onConfirmChange={form.setConfirm}
            onConfirmBlur={form.touchConfirm}
            confirmMismatch={form.confirmMismatch}
            rules={form.rules}
            strength={form.strength}
            disabled={form.locked}
            compromised={form.compromised}
          >
            <CompositionNote />
          </NewPasswordFields>
          {define === null && (
            <Switch
              label={t('signOut')}
              checked={form.signOut}
              onChange={form.setSignOut}
              disabled={form.locked}
            />
          )}
        </DialogBody>
        <DialogFooter
          onCancel={cancel}
          cancelable={!form.pending}
          submitLabel={define === null ? t('submit') : t('define')}
          canSubmit={form.canSubmit}
        />
      </form>
    </ModalDialog>
  )
}
