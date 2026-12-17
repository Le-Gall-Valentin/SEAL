import { type ReactNode, useState } from 'react'
import { isolate } from '@/shared/lib'
import { useMessages } from '@/shared/i18n'
import { CameraIcon, DialogBody, ModalDialog, Sceau } from '@/shared/ui'
import { scanFingerprintMessages } from '../i18n'
import { matchScannedKey } from '../model/matchScannedKey'
import { useQrScanner } from '../model/useQrScanner'

/** Le contact dont on lit le QR : son compte, l'empreinte affichée pour lui, son prénom. */
export interface ScannedContact {
  readonly userId: string
  readonly fingerprint: string
  readonly firstName: string
}

type Phase = 'scan' | 'verifying' | 'verified' | 'mismatch' | 'other_account'

const BUTTON =
  'h-11 rounded-[10px] px-4 font-sans text-[14.5px] font-semibold whitespace-nowrap disabled:opacity-55'
const OUTLINED = `${BUTTON} bg-surface text-ink inset-ring inset-ring-line-strong`

/**
 * KEY-53, ADR 0059 (décisions 4 à 6), Confiance-Cles : « Scanner le QR de … ». La caméra lit jusqu'au premier QR
 * d'empreinte SEAL ; un QR étranger à SEAL est signalé et la lecture continue. Le QR du contact, avec son empreinte,
 * vérifie sa clé par `onVerify` (la même mutation que « Marquer comme vérifiée ») ; tout autre ne change rien et le
 * dit. La caméra s'arrête dès qu'une issue s'affiche.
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
  const [notSeal, setNotSeal] = useState(false)
  const { state, videoRef } = useQrScanner(phase === 'scan', (text) => {
    const match = matchScannedKey(text, contact)
    if (match === 'invalid') {
      setNotSeal(true)
      return true
    }
    if (match !== 'match') {
      setPhase(match)
      return false
    }
    setPhase('verifying')
    void onVerify().then(
      (verified) => {
        setPhase(verified ? 'verified' : 'mismatch')
      },
      // A10 : une panne du stockage ne vérifie rien ; un nouvel essai reste possible.
      () => {
        setPhase('mismatch')
      },
    )
    return false
  })
  const retry = () => {
    setNotSeal(false)
    setPhase('scan')
  }
  const cameraFailed = phase === 'scan' && (state === 'denied' || state === 'unavailable')

  return (
    <ModalDialog
      open
      onClose={onClose}
      closable={phase !== 'verifying'}
      title={t('title', { name })}
      eyebrow={t('eyebrow')}
    >
      <DialogBody>
        {phase === 'scan' && !cameraFailed && (
          <>
            <div className="relative grid h-60 place-items-center overflow-hidden rounded-[14px] bg-camera-bg">
              <video
                ref={videoRef}
                muted
                playsInline
                aria-label={t('camera')}
                className="absolute inset-0 size-full object-cover"
              />
              <Viewfinder />
              <span
                role="status"
                className="absolute inset-x-0 bottom-3 text-center text-[13px] text-camera-fg"
              >
                {notSeal ? t('notSeal') : t('searching')}
              </span>
            </div>
            <p className="m-0 text-[14px] leading-[1.45] text-ink-2">{t('help', { name })}</p>
          </>
        )}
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
        {cameraFailed && state === 'denied' && (
          <Outcome
            variant="danger"
            icon={<AlertIcon />}
            title={t('deniedTitle')}
            text={t('deniedText')}
          />
        )}
        {cameraFailed && state === 'unavailable' && (
          <Outcome
            variant="neutral"
            icon={<CameraIcon />}
            title={t('unavailableTitle')}
            text={t('unavailableText', { name })}
          />
        )}
        <div className="flex justify-end">
          {phase === 'verified' ? (
            <button
              type="button"
              onClick={onClose}
              className={`${BUTTON} bg-accent text-on-accent`}
            >
              {t('done')}
            </button>
          ) : phase === 'mismatch' || phase === 'other_account' ? (
            <button type="button" onClick={retry} className={OUTLINED}>
              {t('retry')}
            </button>
          ) : (
            <button
              type="button"
              disabled={phase === 'verifying'}
              onClick={onClose}
              className={OUTLINED}
            >
              {cameraFailed ? t('close') : t('cancel')}
            </button>
          )}
        </div>
      </DialogBody>
    </ModalDialog>
  )
}

/** Teinte du cadre et du titre d'une issue (Confiance-Cles) ; un échec s'annonce en alerte, le reste en statut. */
const OUTCOME = {
  verified: {
    frame: 'bg-accent-soft inset-ring-accent-line',
    title: 'text-accent-text',
    role: 'status',
  },
  danger: { frame: 'bg-danger-soft inset-ring-danger-line', title: 'text-danger', role: 'alert' },
  neutral: { frame: 'bg-sunken inset-ring-line', title: 'text-ink', role: 'status' },
} as const

/** Une issue de la lecture (Confiance-Cles) : pictogramme, titre et explication, dans un cadre teinté. */
function Outcome({
  variant,
  icon,
  title,
  text,
}: {
  readonly variant: keyof typeof OUTCOME
  readonly icon: ReactNode
  readonly title: string
  readonly text: string
}) {
  const tone = OUTCOME[variant]
  return (
    <div
      role={tone.role}
      className={`flex gap-2.5 rounded-[14px] px-3.5 py-3 text-[13px] leading-[1.4] inset-ring ${tone.frame}`}
    >
      <span className={`mt-px inline-flex flex-none ${tone.title}`}>{icon}</span>
      <span className="flex flex-col gap-0.75">
        <strong className={`text-[14px] ${tone.title}`}>{title}</strong>
        <span className="text-ink-2">{text}</span>
      </span>
    </div>
  )
}

function AlertIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5.2M12 16.2h.01" />
    </svg>
  )
}

/** Les quatre coins du cadre de visée (Confiance-Cles). */
function Viewfinder() {
  return (
    <svg
      width="168"
      height="168"
      viewBox="0 0 168 168"
      fill="none"
      stroke="#E9EDDF"
      strokeWidth="4"
      strokeLinecap="round"
      aria-hidden="true"
      className="relative"
    >
      <path d="M2 34V10a8 8 0 0 1 8-8h24M134 2h24a8 8 0 0 1 8 8v24M166 134v24a8 8 0 0 1-8 8h-24M34 166H10a8 8 0 0 1-8-8v-24" />
    </svg>
  )
}
