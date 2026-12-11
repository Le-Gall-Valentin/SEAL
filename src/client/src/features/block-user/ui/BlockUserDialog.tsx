import { useId } from 'react'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { DialogBody, DialogFooter, FormAlert, ModalDialog } from '@/shared/ui'
import { blockUserMessages } from '../i18n'
import { useBlockUser } from '../model/useBlocks'

interface BlockUserDialogProps {
  /** Le compte à bloquer ; `null` ferme la fenêtre, qui reste montée pour rendre le focus. */
  readonly user: { readonly userId: string; readonly username: string } | null
  /** `blocked` : le compte a été bloqué, la ligne qui avait le focus a disparu. */
  readonly onClose: (blocked: boolean) => void
}

/** FRD-12, ADR 0056 (point 5) : « Bloquer @x ? », dans le cadre de Dialogue-Suppression. */
export function BlockUserDialog({ user, onClose }: BlockUserDialogProps) {
  const t = useMessages(blockUserMessages)
  const textId = useId()
  const blocking = useBlockUser(() => {
    onClose(true)
  })
  const cancel = () => {
    blocking.reset()
    onClose(false)
  }
  return (
    <ModalDialog
      open={user !== null}
      onClose={cancel}
      closable={!blocking.pending}
      title={t('title', { username: isolate(user?.username ?? '') })}
      danger
      describedBy={textId}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (user !== null) {
            blocking.block(user.userId)
          }
        }}
      >
        <DialogBody>
          <p id={textId} className="m-0 text-[14.5px] leading-[1.45] text-ink-2">
            {t('text')}
          </p>
          <FormAlert failure={blocking.formFailure} />
        </DialogBody>
        <DialogFooter
          onCancel={cancel}
          cancelable={!blocking.pending}
          submitLabel={t('submit')}
          canSubmit={!blocking.pending}
        />
      </form>
    </ModalDialog>
  )
}
