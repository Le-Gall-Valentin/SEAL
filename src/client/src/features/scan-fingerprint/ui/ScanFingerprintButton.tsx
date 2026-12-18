import { useState } from 'react'
import { isolate } from '@/shared/lib'
import { useMessages } from '@/shared/i18n'
import { CameraIcon } from '@/shared/ui'
import { scanFingerprintMessages } from '../i18n'
import type { ScannedContact } from '../model/matchScannedKey'
import { ScanFingerprintDialog } from './ScanFingerprintDialog'

/**
 * KEY-53, Securite-Ordinateur : « Scanner le QR de … », sous l'explication et au-dessus de « Marquer comme vérifiée » ;
 * ouvre le dialogue de lecture, monté seulement tant qu'il est ouvert : la caméra ne s'allume qu'à ce moment. Une
 * clé vérifiée retire le bouton (`available` faux), mais le dialogue ouvert reste, pour annoncer la vérification
 * jusqu'à « Terminé ».
 */
export function ScanFingerprintButton({
  contact,
  onVerify,
  available = true,
  disabled = false,
}: {
  readonly contact: ScannedContact
  readonly onVerify: () => Promise<boolean>
  /** Faux une fois la clé vérifiée : rien à lire de plus. */
  readonly available?: boolean
  readonly disabled?: boolean
}) {
  const t = useMessages(scanFingerprintMessages)
  const [open, setOpen] = useState(false)
  return (
    <>
      {available && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen(true)
          }}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-surface text-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong disabled:opacity-55"
        >
          <CameraIcon />
          {t('button', { name: isolate(contact.firstName) })}
        </button>
      )}
      {open && (
        <ScanFingerprintDialog
          contact={contact}
          onVerify={onVerify}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </>
  )
}
