import type { ReactNode } from 'react'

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
export function Outcome({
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
