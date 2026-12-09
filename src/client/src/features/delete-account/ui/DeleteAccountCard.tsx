import { useId, useState } from 'react'
import type { Account } from '@/entities/session'
import { useMessages } from '@/shared/i18n'
import { deleteAccountMessages } from '../i18n'
import { DeleteAccountDialog } from './DeleteAccountDialog'

/**
 * ACC-07, ADR 0055 (décision 6) : carte « Supprimer le compte » de la section Zone dangereuse ; son résumé reprend
 * l'avertissement de Dialogue-Suppression.
 */
export function DeleteAccountCard({
  account,
  passwordSet,
  onReauthRequired,
  headingLevel,
}: {
  readonly account: Account
  readonly passwordSet: boolean
  readonly onReauthRequired: (retry: () => void) => void
  readonly headingLevel: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const t = useMessages(deleteAccountMessages)
  const titleId = useId()
  const [open, setOpen] = useState(false)
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col items-start gap-3 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-6"
    >
      <div>
        <Heading id={titleId} className="m-0 text-[16px] font-bold">
          {t('cardTitle')}
        </Heading>
        <p className="mt-1 mb-0 text-[13px] leading-[1.35] text-ink-3">{t('warning')}</p>
      </div>
      <button
        type="button"
        className="h-9 rounded-[8px] bg-danger px-3 font-sans text-[14px] font-semibold text-on-danger"
        onClick={() => {
          setOpen(true)
        }}
      >
        {t('open')}
      </button>
      <DeleteAccountDialog
        open={open}
        account={account}
        passwordSet={passwordSet}
        onReauthRequired={onReauthRequired}
        onCancel={() => {
          setOpen(false)
        }}
      />
    </section>
  )
}
