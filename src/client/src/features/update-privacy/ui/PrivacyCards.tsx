import { useId } from 'react'
import { useMessages } from '@/shared/i18n'
import { FailureAlert, SegmentedControl, Switch } from '@/shared/ui'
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
  const t = useMessages(privacyMessages)
  const { privacy, change, failure } = useUpdatePrivacy()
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
