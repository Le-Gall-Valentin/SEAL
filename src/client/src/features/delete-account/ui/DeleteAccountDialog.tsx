import { useId, useState } from 'react'
import { PASSWORD_INPUT_MAX_LENGTH } from '@/entities/password'
import type { Account } from '@/entities/session'
import { useMessages } from '@/shared/i18n'
import { DialogBody, DialogFooter, FormAlert, ModalDialog, PasswordField } from '@/shared/ui'
import { deleteAccountMessages } from '../i18n'
import { usernameConfirmed } from '../model/deletion'
import { useDeleteAccount } from '../model/useDeleteAccount'
import { ConfirmUsernameField } from './ConfirmUsernameField'
import { TrashIcon } from './TrashIcon'

interface DeleteAccountDialogProps {
  readonly open: boolean
  readonly account: Account
  /** Faux pour un compte arrivé par un fournisseur : pas de champ Mot de passe (ADR 0055, décision 7). */
  readonly passwordSet: boolean
  readonly onReauthRequired: (retry: () => void) => void
  readonly onCancel: () => void
}

/**
 * ACC-07, Dialogue-Suppression : identifiant ressaisi et mot de passe ; « Supprimer définitivement » reste inactif tant
 * que l'identifiant diffère. Annuler, ou Échap, ferme sans rien supprimer.
 */
export function DeleteAccountDialog({
  open,
  account,
  passwordSet,
  onReauthRequired,
  onCancel,
}: DeleteAccountDialogProps) {
  const t = useMessages(deleteAccountMessages)
  const descriptionId = useId()
  const [typed, setTyped] = useState('')
  const [password, setPassword] = useState('')
  const deletion = useDeleteAccount(account, onReauthRequired)
  const confirmed = usernameConfirmed(typed, account.username)
  const ready =
    confirmed &&
    (!passwordSet || (password !== '' && password.length <= PASSWORD_INPUT_MAX_LENGTH)) &&
    !deletion.pending &&
    !deletion.locked
  const cancel = () => {
    setTyped('')
    setPassword('')
    deletion.reset()
    onCancel()
  }
  return (
    <ModalDialog
      open={open}
      onClose={cancel}
      closable={!deletion.pending}
      title={t('title')}
      subtitle={t('irreversible')}
      danger
      describedBy={descriptionId}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (ready) {
            deletion.submit(typed, passwordSet ? password : null)
          }
        }}
      >
        <DialogBody>
          <p id={descriptionId} className="m-0 text-[14.5px] leading-[1.45] text-ink-2">
            {t('warning')}
          </p>
          <FormAlert failure={deletion.formFailure} />
          <ConfirmUsernameField
            username={account.username}
            value={typed}
            onChange={setTyped}
            confirmed={confirmed}
            disabled={deletion.pending}
          />
          {passwordSet && (
            <PasswordField
              label={t('password')}
              autoComplete="current-password"
              maxLength={PASSWORD_INPUT_MAX_LENGTH}
              value={password}
              onChange={setPassword}
              disabled={deletion.pending || deletion.locked}
              error={deletion.passwordRefused ? t('invalidPassword') : null}
            />
          )}
          {deletion.waiting && (
            <p role="status" className="m-0 text-[13.5px] leading-[1.45] text-ink-2">
              {t('waiting')}
            </p>
          )}
        </DialogBody>
        <DialogFooter
          onCancel={cancel}
          cancelable={!deletion.pending}
          submitLabel={t('submit')}
          submitIcon={<TrashIcon />}
          canSubmit={ready}
        />
      </form>
    </ModalDialog>
  )
}
