import { useMessages } from '@/shared/i18n'
import { CopyIcon } from '@/shared/ui'
import { totpSetupMessages } from '../i18n'
import { recoveryCodesText } from '../model/secretGroups'
import { DownloadIcon, ShieldCheckIcon } from './icons'

/** AUTH-43, Dialogue-2FA (étape 2) : les 10 codes numérotés, « Télécharger (.txt) » et « Copier ». */
export function RecoveryCodes({ codes }: { readonly codes: readonly string[] }) {
  const t = useMessages(totpSetupMessages)
  return (
    <>
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3 text-[14px] font-semibold text-accent-text inset-ring inset-ring-accent-line"
      >
        <ShieldCheckIcon className="flex-none" />
        {t('enabled')}
      </div>
      <p className="m-0 text-[14.5px] leading-[1.45] text-ink-2">{t('keepCodes')}</p>
      <ol
        aria-label={t('codesTitle')}
        className="m-0 grid grid-flow-col grid-cols-2 grid-rows-5 gap-x-4 gap-y-1.5 rounded-[14px] bg-sunken px-4 py-3.5 inset-ring inset-ring-line"
      >
        {codes.map((code, index) => (
          <li key={code} className="flex items-baseline gap-2.5">
            <span className="font-mono text-[12px] text-ink-3">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className="font-mono text-[13.5px] tracking-[0.02em] whitespace-nowrap text-ink">
              {code}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-surface pr-4 pl-3 text-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([recoveryCodesText(codes)], { type: 'text/plain' }),
            )
            const link = document.createElement('a')
            link.href = url
            link.download = t('fileName')
            link.click()
            URL.revokeObjectURL(url)
          }}
        >
          <DownloadIcon />
          {t('download')}
        </button>
        <button
          type="button"
          className="inline-flex h-11 items-center gap-2 rounded-[10px] pr-3.5 pl-3 text-[14.5px] font-semibold text-ink-2"
          onClick={() => {
            // A10 : un refus du presse-papiers ne change rien à l'écran.
            void navigator.clipboard.writeText(recoveryCodesText(codes)).catch(() => undefined)
          }}
        >
          <CopyIcon />
          {t('copy')}
        </button>
      </div>
    </>
  )
}
