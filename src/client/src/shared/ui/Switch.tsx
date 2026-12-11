import { useId } from 'react'

interface SwitchProps {
  readonly label: string
  /** Explication sous le libellé (Parametres-Telephone-Preferences, « Notifications du bureau »). */
  readonly description?: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
  readonly disabled?: boolean
}

/**
 * Interrupteur de la maquette (Parametres-Telephone-Preferences) : bouton role="switch", 44 × 26 px dans une cible de
 * 52 × 44 px, libellé à gauche.
 */
export function Switch({ label, description, checked, onChange, disabled = false }: SwitchProps) {
  const labelId = useId()
  const descriptionId = useId()
  return (
    <div className={`flex gap-3 ${description === undefined ? 'items-center' : 'items-start'}`}>
      {description === undefined ? (
        <span id={labelId} className="min-w-0 flex-1 text-[15px] font-semibold">
          {label}
        </span>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id={labelId} className="text-[15px] font-semibold">
            {label}
          </span>
          <span id={descriptionId} className="text-[13px] leading-[1.4] text-ink-3">
            {description}
          </span>
        </div>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        disabled={disabled}
        className={`grid h-11 w-13 flex-none place-items-center bg-transparent p-0 disabled:opacity-55 ${description === undefined ? '' : '-mt-2.25'}`}
        onClick={() => {
          onChange(!checked)
        }}
      >
        <span
          className={`flex h-6.5 w-11 rounded-full p-0.75 ${checked ? 'justify-end bg-accent' : 'justify-start bg-switch-off'}`}
        >
          <span
            className={`grid size-5 place-items-center rounded-full ${checked ? 'bg-on-accent' : 'bg-thumb-off'}`}
          >
            {checked && (
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="text-accent"
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        </span>
      </button>
    </div>
  )
}
