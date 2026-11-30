import { type ReactNode, useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { acceptKeyChangeMessages } from '../i18n'

interface KeyChangeBannerProps {
  /** Prénom du contact dont la clé a changé. */
  readonly name: string
  /** KEY-51 : accepte la clé montrée par ce message ; rend vrai si elle est adoptée. */
  readonly onAccept: () => Promise<boolean>
  /** Le message `key_changed`, sous son sceau ambre. */
  readonly children: ReactNode
}

/**
 * KEY-51, maquette Etats-Securite : « La clé de Camille a changé » au-dessus du message, « Accepter » au-dessous.
 * « Comparer les empreintes » attend KEY-52 (P1, ADR 0048 décision 1).
 */
export function KeyChangeBanner({ name, onAccept, children }: KeyChangeBannerProps) {
  const t = useMessages(acceptKeyChangeMessages)
  const [accepting, setAccepting] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <span className="self-center rounded-xl bg-warning-soft px-2.5 py-1 text-center text-[11.5px] text-ink-2 inset-ring inset-ring-warning-line">
        {t('changed', { name: isolate(name) })}
      </span>
      {children}
      <div className="flex gap-3.5 text-[12.5px] font-semibold">
        <button
          type="button"
          disabled={accepting}
          onClick={() => {
            setAccepting(true)
            onAccept()
              .catch(() => false)
              .finally(() => {
                setAccepting(false)
              })
          }}
          className="min-h-7 text-ink-2 underline disabled:opacity-60"
        >
          {t('accept')}
        </button>
      </div>
    </div>
  )
}
