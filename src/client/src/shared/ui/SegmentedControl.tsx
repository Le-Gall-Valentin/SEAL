import { type KeyboardEvent, type ReactNode, useId, useRef } from 'react'

export interface SegmentedOption<Value extends string> {
  readonly value: Value
  readonly label: ReactNode
  /** Nom accessible quand le libellé visible n'est pas du texte seul. */
  readonly name?: string
  /** Langue du libellé (« English », `lang="en"`). */
  readonly lang?: string
  /** Classes du texte, la maquette donnant sa taille à chaque option de « Taille du texte ». */
  readonly textClassName?: string
}

interface SegmentedControlProps<Value extends string> {
  readonly label: string
  readonly value: Value
  readonly options: readonly SegmentedOption<Value>[]
  readonly onChange: (value: Value) => void
  /** Identifiant de l'aide sous le sélecteur (aria-describedby). */
  readonly describedBy?: string
  readonly disabled?: boolean
}

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown'])
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp'])

/**
 * Parametres-Telephone-Preferences : sélecteur segmenté, groupe de boutons radio (WAI-ARIA) sur fond --sunken, l'option
 * choisie en --raised avec --seg-shadow de la maquette (--shadow-raised). Les flèches passent d'une option à l'autre et la choisissent.
 */
export function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onChange,
  describedBy,
  disabled = false,
}: SegmentedControlProps<Value>) {
  const labelId = useId()
  const group = useRef<HTMLDivElement>(null)

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = NEXT_KEYS.has(event.key) ? 1 : PREVIOUS_KEYS.has(event.key) ? -1 : 0
    if (step === 0) {
      return
    }
    event.preventDefault()
    const index = options.findIndex((option) => option.value === value)
    const next = options[(index + step + options.length) % options.length]
    if (next === undefined) {
      return
    }
    onChange(next.value)
    group.current?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus()
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-[13px] font-semibold text-ink-2">
        {label}
      </span>
      <div
        ref={group}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-xl bg-sunken p-0.75 inset-ring inset-ring-line"
      >
        {options.map((option) => {
          const checked = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              data-value={option.value}
              aria-checked={checked}
              aria-label={option.name}
              lang={option.lang}
              tabIndex={checked ? 0 : -1}
              disabled={disabled}
              onClick={() => {
                onChange(option.value)
              }}
              onKeyDown={onKeyDown}
              className={`inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-[9px] font-sans font-semibold disabled:opacity-55 ${
                option.textClassName ?? 'text-[13.5px]'
              } ${checked ? 'bg-raised text-ink shadow-seg inset-ring inset-ring-line-strong' : 'text-ink-2'}`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
