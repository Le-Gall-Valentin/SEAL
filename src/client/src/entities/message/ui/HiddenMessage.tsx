import { useDateStyle, useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { LockIcon, Sceau } from '@/shared/ui'
import { messageMessages } from '../i18n'
import { clockLabel } from '../model/thread'
import type { MessageEntryProps } from './messageEntryProps'

/** Bloc rouge : Etats-Securite (ordinateur, tablette) ; Conv-Telephone-Fil, plus aéré (sa colonne fait 88 %). */
const REFUSED = {
  regular: {
    box: 'max-w-full gap-1.25 rounded-[4px_14px_14px_14px] px-3 py-2.5 text-[12.5px]',
    title: 'gap-1.5 text-[13px]',
  },
  roomy: {
    box: 'max-w-full gap-1.5 rounded-[4px_16px_16px_16px] px-3.5 py-3 text-[13px]',
    title: 'gap-2 text-[14px]',
  },
} as const

/** CDC 7.7, maquette Etats-Securite : signature invalide ou message altéré, rouge, contenu masqué. */
export function RefusedMessage({
  status,
  at,
  claimedUsername,
  variant = 'large',
}: MessageEntryProps & {
  readonly status: 'signature_invalid' | 'integrity_failed'
  readonly at: number
}) {
  const t = useMessages(messageMessages)
  const style = useDateStyle()
  const roomy = variant === 'small'
  const title = status === 'signature_invalid' ? t('signatureInvalidTitle') : t('integrityTitle')
  return (
    <div
      role="group"
      aria-label={title}
      className={`box-border flex flex-col self-start border border-danger-line bg-danger-soft leading-[1.4] ${REFUSED[roomy ? 'roomy' : 'regular'].box}`}
    >
      <span
        className={`flex items-center font-bold text-danger ${REFUSED[roomy ? 'roomy' : 'regular'].title}`}
      >
        <Sceau variant="failed" size={roomy ? 16 : 14} decorative />
        {title}
      </span>
      <span className="text-ink-2">
        {status === 'integrity_failed' ? (
          t('integrityText')
        ) : claimedUsername === undefined ? (
          t('signatureInvalidUnknown')
        ) : (
          <>
            {t('signatureInvalidBefore')}
            <span className="font-mono text-[12px]">{isolate(`@${claimedUsername}`)}</span>
            {t('signatureInvalidAfter')}
          </>
        )}
      </span>
      <span className="self-end text-[11.5px] text-ink-3">
        {t('hiddenAt', { time: clockLabel(at, style) })}
      </span>
    </div>
  )
}

/** CDC 7.7, maquette Etats-Securite : aucune clé utilisable ici, gris, sans sceau. */
export function UnreadableMessage({ at }: { readonly at: number }) {
  const t = useMessages(messageMessages)
  const style = useDateStyle()
  return (
    <div className="box-border flex max-w-full items-center gap-2 self-start rounded-[4px_14px_14px_14px] bg-sunken px-3 py-2.25 text-[13.5px] text-ink-3 italic inset-ring inset-ring-line">
      <LockIcon size={14} />
      <span>{t('undecryptable')}</span>
      <span className="text-[11.5px] not-italic">{clockLabel(at, style)}</span>
    </div>
  )
}
