import { useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { AlertIcon, CameraIcon } from '@/shared/ui'
import { scanFingerprintMessages } from '../i18n'
import { matchScannedKey, type ScanMatch, type ScannedContact } from '../model/matchScannedKey'
import { useQrScanner } from '../model/useQrScanner'
import { CameraFrame } from './CameraFrame'
import { OUTLINED } from './buttons'
import { Outcome } from './Outcome'

/**
 * KEY-53, Confiance-Cles : un essai de lecture, remonté à chaque « Réessayer ». La caméra lit jusqu'au premier QR
 * d'empreinte SEAL ; un QR étranger à SEAL est signalé et la lecture continue ; le QR d'une empreinte SEAL passe à
 * `onRead`, et la caméra s'arrête. Une caméra refusée ou absente le dit, avec « Fermer ».
 */
export function ScanStep({
  contact,
  name,
  onRead,
  onClose,
}: {
  readonly contact: ScannedContact
  readonly name: string
  readonly onRead: (match: Exclude<ScanMatch, 'invalid'>) => void
  readonly onClose: () => void
}) {
  const t = useMessages(scanFingerprintMessages)
  const [notSeal, setNotSeal] = useState(false)
  const { state, videoRef } = useQrScanner(true, (text) => {
    const match = matchScannedKey(text, contact)
    if (match === 'invalid') {
      setNotSeal(true)
      return true
    }
    onRead(match)
    return false
  })
  const failed = state === 'denied' || state === 'unavailable'
  return (
    <>
      {!failed && (
        <>
          <CameraFrame
            label={t('camera')}
            videoRef={videoRef}
            status={notSeal ? t('notSeal') : t('searching')}
          />
          <p className="m-0 text-[14px] leading-[1.45] text-ink-2">{t('help', { name })}</p>
        </>
      )}
      {state === 'denied' && (
        <Outcome
          variant="danger"
          icon={<AlertIcon />}
          title={t('deniedTitle')}
          text={t('deniedText')}
        />
      )}
      {state === 'unavailable' && (
        <Outcome
          variant="neutral"
          icon={<CameraIcon />}
          title={t('unavailableTitle')}
          text={t('unavailableText', { name })}
        />
      )}
      <div className="flex justify-end">
        <button type="button" onClick={onClose} className={OUTLINED}>
          {failed ? t('close') : t('cancel')}
        </button>
      </div>
    </>
  )
}
