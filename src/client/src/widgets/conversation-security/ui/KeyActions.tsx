import { type ScannedContact, ScanFingerprintButton } from '@/features/scan-fingerprint'
import { useMessages } from '@/shared/i18n'
import { conversationSecurityMessages } from '../i18n'
import { CheckIcon } from './icons'

/**
 * KEY-51, KEY-52, KEY-53 (Securite-Ordinateur) : les actions sur la clé comparée, sous l'explication. Lire le QR du
 * contact et « Marquer comme vérifiée » vérifient par la même mutation (ADR 0059, décision 6) ; « Accepter sans
 * vérifier » ne s'offre qu'à une clé changée. Le bouton de lecture reste monté tant que les empreintes se comparent,
 * pour que son dialogue annonce la vérification qu'il a faite.
 */
export function KeyActions({
  contact,
  verified,
  changed,
  busy,
  onScanned,
  onVerify,
  onAccept,
}: {
  readonly contact: ScannedContact
  readonly verified: boolean
  readonly changed: boolean
  readonly busy: boolean
  /** La vérification par QR : vrai si la clé montrée est maintenant vérifiée. */
  readonly onScanned: () => Promise<boolean>
  readonly onVerify: () => void
  readonly onAccept: () => void
}) {
  const t = useMessages(conversationSecurityMessages)
  return (
    <>
      <ScanFingerprintButton
        contact={contact}
        onVerify={onScanned}
        available={!verified}
        disabled={busy}
      />
      {!verified && (
        <button
          type="button"
          disabled={busy}
          onClick={onVerify}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-accent text-[14.5px] font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-55"
        >
          <CheckIcon />
          {t('markVerified')}
        </button>
      )}
      {changed && (
        <button
          type="button"
          disabled={busy}
          onClick={onAccept}
          className="-mt-2 h-11 rounded-[10px] text-[14px] font-semibold text-ink-2 disabled:opacity-55"
        >
          {t('acceptUnverified')}
        </button>
      )}
    </>
  )
}
