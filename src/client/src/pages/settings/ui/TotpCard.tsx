import { useId, useState } from 'react'
import type { Account } from '@/entities/session'
import { ReauthDialog } from '@/features/reauthenticate'
import { RecoveryCodesDialog, TotpDisableDialog, TotpEnableDialog } from '@/features/totp-setup'
import { useMessages } from '@/shared/i18n'
import { settingsMessages } from '../i18n'
import { recoveryCodesLabel } from '../model/recoveryCodesLabel'

type Open = 'enable' | 'disable' | 'codes' | null

/**
 * AUTH-40 à AUTH-44, Parametres-Tablette : carte « Double authentification (TOTP) ». L'état vient de /me
 * (totpEnabled). Chaque geste exige le mode sudo, sauf la vérification du code d'activation ; un 403 REAUTH_REQUIRED
 * ouvre la ré-authentification, puis rejoue le geste (ADR 0034).
 */
export function TotpCard({
  account,
  headingLevel,
}: {
  readonly account: Account
  readonly headingLevel: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const t = useMessages(settingsMessages)
  const id = useId()
  const [open, setOpen] = useState<Open>(null)
  const [pendingRetry, setPendingRetry] = useState<{ readonly retry: () => void } | null>(null)
  const close = () => {
    setOpen(null)
  }
  const onReauthRequired = (retry: () => void) => {
    setPendingRetry({ retry })
  }
  const enabled = account.totpEnabled
  return (
    <section
      aria-labelledby={`${id}-titre`}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Heading id={`${id}-titre`} className="m-0 text-[16px] font-bold">
            {t('totpTitle')}
          </Heading>
          <p className="m-0 text-[13px] leading-[1.4] text-ink-3">
            {enabled ? t('totpOn') : t('totpOff')}
          </p>
        </div>
        <button
          type="button"
          className="-mt-1.5 -mr-1.5 min-h-11 flex-none rounded-[8px] px-3 text-[14px] font-semibold text-ink-2"
          onClick={() => {
            setOpen(enabled ? 'disable' : 'enable')
          }}
        >
          {enabled ? t('totpDisable') : t('totpEnable')}
        </button>
      </div>
      {enabled && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-[13.5px] leading-[1.35] text-ink-2 inset-ring inset-ring-accent-line"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="flex-none text-accent-text"
          >
            <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z" />
            <path d="M8.8 12.2l2.2 2.2 4.3-4.4" />
          </svg>
          <span className="min-w-0 flex-1">{t('totpEnabled')}</span>
          <button
            type="button"
            className="-my-3 min-h-11 flex-none font-mono text-[12px] text-ink-3"
            onClick={() => {
              setOpen('codes')
            }}
          >
            {t(recoveryCodesLabel(account.recoveryCodesLeft), {
              count: account.recoveryCodesLeft,
            })}
          </button>
        </div>
      )}
      {open === 'enable' && (
        <TotpEnableDialog onClose={close} onReauthRequired={onReauthRequired} />
      )}
      {open === 'disable' && (
        <TotpDisableDialog onClose={close} onReauthRequired={onReauthRequired} />
      )}
      {open === 'codes' && (
        <RecoveryCodesDialog onClose={close} onReauthRequired={onReauthRequired} />
      )}
      <ReauthDialog
        open={pendingRetry !== null}
        onReauthenticated={() => {
          pendingRetry?.retry()
          setPendingRetry(null)
        }}
        onCancel={() => {
          // Le geste refusé n'a rien écrit : son dialogue se ferme avec la ré-authentification.
          setPendingRetry(null)
          setOpen(null)
        }}
      />
    </section>
  )
}
