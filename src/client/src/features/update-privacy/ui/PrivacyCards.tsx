import { useId } from 'react'
import type { Privacy } from '@/entities/preferences'
import { useMessages } from '@/shared/i18n'
import type { SettingsFailure } from '@/shared/lib'
import { FailureAlert, LoadErrorState, SegmentedControl, Switch } from '@/shared/ui'
import { privacyMessages } from '../i18n'
import { useUpdatePrivacy } from '../model/useUpdatePrivacy'

interface PrivacyCardsProps {
  readonly headingLevel: 2 | 3
}

const CARD = 'flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5'

/**
 * ACC-06, ADR 0056 (point 5) : « Invitations » (FRD-03), accusés de lecture (NR-04) et indicateur de frappe (CNV-09).
 * Chaque choix s'applique et s'enregistre aussitôt.
 */
export function PrivacyCards({ headingLevel }: PrivacyCardsProps) {
  const { privacy, loadFailed, retry, change, failure } = useUpdatePrivacy()
  // Échec fermé (NR-04) : tant que la confidentialité n'est pas lue, rien n'est réglable ni enregistré.
  if (privacy === undefined) {
    return loadFailed ? (
      <LoadErrorState heading={headingLevel === 2 ? 'h2' : 'h3'} onRetry={retry} />
    ) : null
  }
  return (
    <LoadedPrivacyCards
      headingLevel={headingLevel}
      privacy={privacy}
      change={change}
      failure={failure}
    />
  )
}

interface LoadedPrivacyCardsProps extends PrivacyCardsProps {
  readonly privacy: Privacy
  readonly change: (patch: Partial<Privacy>) => void
  readonly failure: SettingsFailure | null
}

function LoadedPrivacyCards({ headingLevel, privacy, change, failure }: LoadedPrivacyCardsProps) {
  const t = useMessages(privacyMessages)
  const id = useId()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <div className="flex flex-col gap-3.5 sm:gap-4 lg:gap-5">
      {failure !== null && <FailureAlert failure={failure} />}
      <section aria-labelledby={id} className={CARD}>
        <Heading id={id} className="m-0 text-[16px] font-bold">
          {t('invitations')}
        </Heading>
        <SegmentedControl
          label={t('whoCanInvite')}
          value={privacy.invitationPolicy}
          onChange={(invitationPolicy) => {
            change({ invitationPolicy })
          }}
          options={[
            { value: 'EVERYONE', label: t('everyone') },
            { value: 'NOBODY', label: t('nobody') },
          ]}
        />
      </section>
      <div className={CARD}>
        <Switch
          label={t('readReceipts')}
          description={t('readReceiptsHelp')}
          checked={privacy.readReceipts}
          onChange={(readReceipts) => {
            change({ readReceipts })
          }}
        />
        <div className="border-t border-line pt-3">
          <Switch
            label={t('typing')}
            description={t('typingHelp')}
            checked={privacy.typingIndicators}
            onChange={(typingIndicators) => {
              change({ typingIndicators })
            }}
          />
        </div>
      </div>
    </div>
  )
}
