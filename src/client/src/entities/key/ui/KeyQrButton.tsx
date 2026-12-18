import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { DialogBody, ModalDialog, QrIcon } from '@/shared/ui'
import { keyMessages } from '../i18n'
import { fingerprintQrPayload } from '../model/fingerprintQr'
import { FingerprintBlocks } from './FingerprintBlocks'

/** Niveau de correction du QR du TOTP (Dialogue-2FA) : lisible par une caméra d'ordinateur portable. */
const QR_LEVEL = 'M'

interface KeyQrButtonProps {
  /** Le compte de la session : le QR lie l'empreinte à ce compte (ADR 0059, décision 5). */
  readonly userId: string
  readonly username: string
  readonly fingerprint: string
  /** Nom accessible du bouton, celui de l'écran qui le montre. */
  readonly label: string
  /** Au-dessus du titre : « Mes clés » ou « Sécurité de la conversation ». */
  readonly eyebrow: string
  /** 19 dans Parametres-Tablette, 18 dans Securite-Ordinateur. */
  readonly iconSize?: number
  readonly className: string
}

/**
 * KEY-53, ADR 0059 (décision 5), Confiance-Cles : « Afficher le QR » ouvre « Faire scanner votre clé », le QR
 * `SEAL-fpr-v1` de votre empreinte, votre identifiant et les 16 blocs, pour que votre contact le lise par sa caméra.
 * Le QR ne porte rien de secret.
 */
export function KeyQrButton({
  userId,
  username,
  fingerprint,
  label,
  eyebrow,
  iconSize,
  className,
}: KeyQrButtonProps) {
  const t = useMessages(keyMessages)
  const [open, setOpen] = useState(false)
  const close = () => {
    setOpen(false)
  }
  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          setOpen(true)
        }}
        className={className}
      >
        <QrIcon size={iconSize} />
      </button>
      {open && (
        <ModalDialog open onClose={close} closable title={t('qrTitle')} eyebrow={eyebrow}>
          <DialogBody>
            <p className="m-0 text-[14.5px] leading-[1.45] text-ink-2">{t('qrText')}</p>
            <div className="flex flex-wrap items-center gap-5">
              <div className="size-42 flex-none rounded-[14px] bg-qr-bg p-2 inset-ring inset-ring-line-strong">
                <QRCodeSVG
                  value={fingerprintQrPayload(userId, fingerprint)}
                  size={152}
                  marginSize={2}
                  level={QR_LEVEL}
                  className="[&_path:last-of-type]:fill-qr-fg"
                  role="img"
                  aria-label={t('qrLabel')}
                />
              </div>
              <div className="flex shrink-0 grow basis-auto flex-col gap-2">
                <span className="font-mono text-[13px] text-ink-3">@{username}</span>
                <FingerprintBlocks fingerprint={fingerprint} label={t('qrBlocks')} />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={close}
                className="h-11 rounded-[10px] bg-surface px-4 font-sans text-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong"
              >
                {t('close')}
              </button>
            </div>
          </DialogBody>
        </ModalDialog>
      )}
    </>
  )
}
