import { useId, useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { Alert, DialogBody, DialogFooter, FailureAlert, KeyIcon, ModalDialog } from '@/shared/ui'
import { logoutMessages } from '../i18n'
import { useEraseKeys } from '../model/useEraseKeys'

/**
 * nav : navigation des Paramètres sur ordinateur et tablette (13,5 px, 4 px sous « Se déconnecter ») ; list : liste du
 * téléphone (14 px) ; outlined : action entourée d'une carte d'état (Etats-Cles, ADR 0061 décision 12).
 */
type EraseKeysVariant = 'nav' | 'list' | 'outlined'

const VARIANTS: Readonly<Record<EraseKeysVariant, string>> = {
  nav: 'mt-1 w-full justify-center rounded-[10px] bg-transparent px-2.5 py-2 text-center text-[13.5px] leading-[1.3]',
  list: 'justify-center rounded-[10px] bg-transparent px-3 py-2 text-center text-[14px] leading-[1.3]',
  // Le libellé long passe à la ligne : hauteur minimale de 44 px, texte à gauche de l'icône.
  outlined:
    'rounded-[10px] bg-surface py-2 pr-4 pl-3 text-left text-[14.5px] leading-[1.3] inset-ring inset-ring-line-strong',
}

interface EraseKeysButtonProps {
  readonly variant: EraseKeysVariant
}

/**
 * KEY-42, ADR 0054 (décision 1) : « Se déconnecter et effacer les clés de cet appareil », sous « Se déconnecter », et
 * sa confirmation Dialogue-Effacer-Cles. Annuler, ou Échap, ferme sans rien effacer.
 */
export function EraseKeysButton({ variant }: EraseKeysButtonProps) {
  const t = useMessages(logoutMessages)
  const [open, setOpen] = useState(false)
  const erasing = useEraseKeys()
  const textId = useId()
  const cancel = () => {
    erasing.reset()
    setOpen(false)
  }
  return (
    <>
      <button
        type="button"
        className={`flex min-h-11 items-center gap-2 font-sans font-semibold text-danger ${VARIANTS[variant]}`}
        onClick={() => {
          setOpen(true)
        }}
      >
        <KeyIcon className="flex-none" />
        {t('eraseKeys')}
      </button>
      <ModalDialog
        open={open}
        onClose={cancel}
        closable={!erasing.pending}
        title={t('eraseTitle')}
        danger
        icon={<KeyIcon size={22} strokeWidth={1.8} />}
        closeButton={false}
        describedBy={textId}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            erasing.erase()
          }}
        >
          <DialogBody>
            <p id={textId} className="m-0 text-[14.5px] leading-[1.45] text-ink-2">
              {t('eraseText')}
            </p>
            {erasing.waiting && (
              <p role="status" className="m-0 text-[13.5px] leading-[1.45] text-ink-2">
                {t('eraseWaiting')}
              </p>
            )}
            {erasing.failure?.kind === 'erase' && <Alert variant="error">{t('eraseFailed')}</Alert>}
            {(erasing.failure?.kind === 'network' || erasing.failure?.kind === 'unexpected') && (
              <FailureAlert failure={{ kind: erasing.failure.kind }} />
            )}
          </DialogBody>
          <DialogFooter
            onCancel={cancel}
            cancelable={!erasing.pending}
            submitLabel={t('eraseSubmit')}
            canSubmit={!erasing.pending}
          />
        </form>
      </ModalDialog>
    </>
  )
}
