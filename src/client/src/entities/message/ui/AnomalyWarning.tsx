import { useDateStyle, useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { messageMessages } from '../i18n'
import type { MessageStatus } from '../model/receptionRules'
import { clockLabel } from '../model/thread'
import type { MessageEntryProps } from './messageEntryProps'

export type Anomaly = Extract<
  MessageStatus,
  'replayed' | 'gap' | 'clock_skew' | 'recipients_mismatch'
>

const ANOMALY = {
  replayed: { title: 'replayedTitle', text: 'replayedText', anonymous: 'replayedTextAnonymous' },
  gap: { title: 'gapTitle', text: 'gapText', anonymous: 'gapTextAnonymous' },
  clock_skew: {
    title: 'clockSkewTitle',
    text: 'clockSkewText',
    anonymous: 'clockSkewTextAnonymous',
  },
  recipients_mismatch: {
    title: 'recipientsTitle',
    text: 'recipientsText',
    anonymous: 'recipientsTextAnonymous',
  },
} as const

/** CDC 7.7, maquette Etats-Securite : avertissement ambre et son explication, au-dessus de la bulle. */
export function AnomalyWarning({
  status,
  view,
  mine,
  senderName,
  gap,
}: MessageEntryProps & { readonly status: Anomaly }) {
  const t = useMessages(messageMessages)
  const style = useDateStyle()
  const keys = ANOMALY[status]
  const title = t(keys.title)
  const bounds = gap ?? { from: view.serverReceivedAt, to: view.serverReceivedAt }
  const params = {
    name: isolate(senderName ?? ''),
    from: clockLabel(bounds.from, style),
    to: clockLabel(bounds.to, style),
  }
  return (
    <div
      role="group"
      aria-label={title}
      className={`box-border flex max-w-full flex-col gap-0.75 rounded-xl border border-warning-line bg-warning-soft px-3 py-2.25 text-[12.5px] leading-[1.4] ${mine ? 'self-end' : 'self-start'}`}
    >
      <span className="text-[13px] font-bold text-warning">{title}</span>
      <span className="text-ink-2">
        {senderName === undefined ? t(keys.anonymous, params) : t(keys.text, params)}
      </span>
    </div>
  )
}
