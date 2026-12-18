import { useState } from 'react'
import { isolate } from '@/shared/lib'
import { useMessages } from '@/shared/i18n'
import { AlertIcon, DialogBody, FailureAlert, ModalDialog, Sceau } from '@/shared/ui'
import { scanFingerprintMessages } from '../i18n'
import type { ScanMatch, ScannedContact } from '../model/matchScannedKey'
import { BUTTON, OUTLINED } from './buttons'
import { CameraFrame } from './CameraFrame'
import { Outcome } from './Outcome'
import { ScanStep } from './ScanStep'

type Phase = 'scan' | 'verifying' | 'verified' | 'mismatch' | 'other_account' | 'failed'

/**
 * KEY-53, ADR 0059 (décisions 4 à 6 et 13), Confiance-Cles : « Scanner le QR de … ». Le QR du contact, avec son
 * empreinte, vérifie sa clé par `onVerify` (la même mutation que « Marquer comme vérifiée ») ; tout autre ne change
 * rien et le dit. Une panne de l'enregistrement n'accuse pas le QR : l'échec générique, et « Réessayer ».
 */
export function ScanFingerprintDialog({
  contact,
  onVerify,
  onClose,
}: {
  readonly contact: ScannedContact
  /** Vrai si la clé montrée du contact est maintenant vérifiée. */
  readonly onVerify: () => Promise<boolean>
  readonly onClose: () => void
}) {
  const t = useMessages(scanFingerprintMessages)
  const name = isolate(contact.firstName)
  const [phase, setPhase] = useState<Phase>('scan')
  const [attempt, setAttempt] = useState(0)
  const read = (match: Exclude<ScanMatch, 'invalid'>) => {
    if (match !== 'match') {
      setPhase(match)
      return
    }
    setPhase('verifying')
    void onVerify().then(
      (verified) => {
        setPhase(verified ? 'verified' : 'mismatch')
      },
      // A10, décision 13 : une panne du stockage ne vérifie rien, sans accuser le QR ; un nouvel essai reste possible.
      () => {
        setPhase('failed')
      },
    )
  }
  const retry = () => {
    setAttempt((count) => count + 1)
    setPhase('scan')
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      closable={phase !== 'verifying'}
      title={t('title', { name })}
      eyebrow={t('eyebrow')}
    >
      <DialogBody>
        {phase === 'scan' ? (
          <ScanStep key={attempt} contact={contact} name={name} onRead={read} onClose={onClose} />
        ) : (
          <>
            {phase === 'verifying' && <CameraFrame label={t('camera')} />}
            {phase === 'verified' && (
              <Outcome
                variant="verified"
                icon={<Sceau variant="verified" size={18} decorative />}
                title={t('verifiedTitle', { name })}
                text={t('verifiedText', { name })}
              />
            )}
            {phase === 'mismatch' && (
              <Outcome
                variant="danger"
                icon={<AlertIcon />}
                title={t('mismatchTitle', { name })}
                text={t('mismatchText', { name })}
              />
            )}
            {phase === 'other_account' && (
              <Outcome
                variant="danger"
                icon={<AlertIcon />}
                title={t('otherTitle', { name })}
                text={t('otherText')}
              />
            )}
            {phase === 'failed' && <FailureAlert failure={{ kind: 'unexpected' }} />}
            <div className="flex justify-end">
              {phase === 'verified' ? (
                <button
                  type="button"
                  onClick={onClose}
                  className={`${BUTTON} bg-accent text-on-accent`}
                >
                  {t('done')}
                </button>
              ) : phase === 'verifying' ? (
                <button type="button" disabled className={OUTLINED}>
                  {t('cancel')}
                </button>
              ) : (
                <button type="button" onClick={retry} className={OUTLINED}>
                  {t('retry')}
                </button>
              )}
            </div>
          </>
        )}
      </DialogBody>
    </ModalDialog>
  )
}
