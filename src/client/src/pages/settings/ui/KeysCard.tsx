import { useId, useState } from 'react'
import { usePinnedAuthorityFingerprint } from '@/entities/authority'
import {
  CopyFingerprintButton,
  Empreinte,
  FingerprintBlocks,
  KeyQrButton,
  useFingerprint,
} from '@/entities/key'
import { useOwnIdentity, useRecoveryKeyCreatedAt } from '@/entities/keyring'
import type { Account } from '@/entities/session'
import { KeySetupDialog } from '@/features/key-setup'
import { ReauthDialog } from '@/features/reauthenticate'
import { useDateFormat, useMessages } from '@/shared/i18n'
import { KeyIcon } from '@/shared/ui'
import { settingsMessages } from '../i18n'
import { ShieldIcon } from './icons'

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }

/**
 * KEY-10, KEY-35, KEY-52, ADR 0054 (décisions 3 à 5), Parametres-Tablette : carte « Mes clés ». Votre empreinte (motif
 * de 96 px et 16 blocs) et la date de votre clé d'identité ; la clé de récupération, sa date et « Régénérer… », qui
 * ouvre Dialogue-Cle-Recuperation en mode sudo ; l'empreinte de l'Autorité épinglée sur l'appareil, en blocs seuls.
 * Échec fermé : une empreinte ou une date non lue n'est pas affichée.
 */
export function KeysCard({
  account,
  headingLevel,
}: {
  readonly account: Account
  readonly headingLevel: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const t = useMessages(settingsMessages)
  // ACC-05 : dates dans la langue de l'interface.
  const DATE = useDateFormat(DATE_OPTIONS)
  const id = useId()
  const own = useOwnIdentity(account.id)
  const fingerprint = useFingerprint(own?.ikPublic)
  const authority = usePinnedAuthorityFingerprint()
  const recovery = useRecoveryKeyCreatedAt(account.id)
  const [regenerating, setRegenerating] = useState(false)
  // AUTH-55, ADR 0034 : la régénération refusée faute de mode sudo, relancée après la ré-authentification.
  const [pendingRetry, setPendingRetry] = useState<{ readonly retry: () => void } | null>(null)
  return (
    <section
      aria-labelledby={`${id}-titre`}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Heading id={`${id}-titre`} className="m-0 text-[16px] font-bold">
            {t('keysTitle')}
          </Heading>
          <p className="m-0 text-[13px] leading-[1.4] text-ink-3">{t('keysText')}</p>
        </div>
        {fingerprint !== undefined && own !== undefined && (
          // KEY-53, ADR 0059 : votre QR, à faire scanner par un contact.
          <KeyQrButton
            userId={account.id}
            username={own.username}
            fingerprint={fingerprint}
            label={t('showQr')}
            eyebrow={t('keysTitle')}
            iconSize={19}
            className="-mt-1.5 grid size-11 flex-none place-items-center rounded-[10px] text-ink-2"
          />
        )}
        {fingerprint !== undefined && (
          <CopyFingerprintButton
            fingerprint={fingerprint}
            label={t('copyFingerprint')}
            iconSize={19}
            className="-mt-1.5 -mr-1.5 grid size-11 flex-none place-items-center rounded-[10px] text-ink-2"
          />
        )}
      </div>
      {own !== undefined && fingerprint !== undefined && (
        <div className="flex flex-wrap items-start gap-5 rounded-[14px] bg-sunken p-4 inset-ring inset-ring-line">
          <Empreinte fingerprint={fingerprint} size={96} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="text-[13px] text-ink-3">
              {t('identityKey', { date: DATE.format(own.createdAt) })}
            </span>
            <FingerprintBlocks fingerprint={fingerprint} label={t('identityBlocks')} />
            <span className="font-mono text-[13px] text-ink-3">@{own.username}</span>
          </div>
        </div>
      )}
      <div className="flex min-h-11 items-center gap-3">
        <KeyIcon size={20} className="flex-none text-ink-2" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[14.5px] font-semibold">{t('recoveryKey')}</span>
          <span className="text-[13px] leading-[1.35] text-ink-3">
            {recovery.createdAt === undefined
              ? t('recoveryText')
              : t('recoveryTextDated', { date: DATE.format(recovery.createdAt) })}
          </span>
        </span>
        <button
          type="button"
          onClick={() => {
            setRegenerating(true)
          }}
          className="-mr-1.5 min-h-11 flex-none rounded-[8px] px-3 text-[14px] font-semibold text-ink-2"
        >
          {t('regenerate')}
        </button>
      </div>
      {authority !== undefined && (
        <div className="flex items-start gap-3 border-t border-line pt-3">
          <span className="mt-px text-ink-2">
            <ShieldIcon size={20} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="flex flex-col gap-0.5">
              <span className="text-[14.5px] font-semibold">{t('authority')}</span>
              <span className="text-[13px] leading-[1.35] text-ink-3">{t('authorityText')}</span>
            </span>
            <FingerprintBlocks fingerprint={authority} label={t('authorityBlocks')} />
          </span>
        </div>
      )}
      {regenerating && (
        <KeySetupDialog
          owner={{ userId: account.id, username: account.username }}
          variant="regenerate"
          onDone={() => {
            setRegenerating(false)
            recovery.refresh()
          }}
          onReauthRequired={(retry) => {
            setPendingRetry({ retry })
          }}
        />
      )}
      <ReauthDialog
        open={pendingRetry !== null}
        onReauthenticated={() => {
          pendingRetry?.retry()
          setPendingRetry(null)
        }}
        onCancel={() => {
          // ADR 0054 (décision 18) : 403 REAUTH_REQUIRED prouve que rien n'a été écrit ; Dialogue-Cle-Recuperation se
          // ferme aussi, et son démontage rend le verrou des clés.
          setPendingRetry(null)
          setRegenerating(false)
        }}
      />
    </section>
  )
}
