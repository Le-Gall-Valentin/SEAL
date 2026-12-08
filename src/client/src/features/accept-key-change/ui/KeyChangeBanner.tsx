import { type ReactNode, useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { acceptKeyChangeMessages } from '../i18n'

interface KeyChangeBannerProps {
  /** Prénom du contact dont la clé a changé ; absent pour un ancien membre (ADR 0048, décision 12). */
  readonly name: string | undefined
  /** KEY-51 : accepte la clé montrée par ce message ; rend vrai si elle est adoptée. */
  readonly onAccept: () => Promise<boolean>
  /** KEY-52 : ouvre la comparaison des empreintes ; absent quand le contact n'est plus membre (ADR 0048, décision 12). */
  readonly onCompare?: (() => void) | undefined
  /** Le message `key_changed`, sous son sceau ambre. */
  readonly children: ReactNode
}

/**
 * KEY-51, maquette Etats-Securite : « La clé de Camille a changé » au-dessus du dernier message à la nouvelle clé,
 * « Comparer les empreintes » (KEY-52, ADR 0054 décision 6) et « Accepter » au-dessous (ADR 0048, décision 11).
 */
export function KeyChangeBanner({ name, onAccept, onCompare, children }: KeyChangeBannerProps) {
  const t = useMessages(acceptKeyChangeMessages)
  const [accepting, setAccepting] = useState(false)
  const [stale, setStale] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <span className="self-center rounded-xl bg-warning-soft px-2.5 py-1 text-center text-[11.5px] text-ink-2 inset-ring inset-ring-warning-line">
        {name === undefined ? t('changedFormer') : t('changed', { name: isolate(name) })}
      </span>
      {children}
      <div className="flex gap-3.5 text-[12.5px] font-semibold">
        {onCompare !== undefined && (
          <button type="button" onClick={onCompare} className="min-h-7 text-warning underline">
            {t('compare')}
          </button>
        )}
        <button
          type="button"
          disabled={accepting}
          onClick={() => {
            setAccepting(true)
            setStale(false)
            void onAccept()
              .then(
                (adopted) => {
                  // ADR 0048 décision 11 : une clé plus récente attend déjà ; celle-ci n'est pas adoptée.
                  setStale(!adopted)
                },
                // A10 : une panne (stockage) n'est pas une clé remplacée ; un nouvel essai reste possible.
                () => undefined,
              )
              .finally(() => {
                setAccepting(false)
              })
          }}
          className="min-h-7 text-ink-2 underline disabled:opacity-60"
        >
          {t('accept')}
        </button>
        <span role="status" className="font-normal text-ink-2">
          {stale ? t('stale') : ''}
        </span>
      </div>
    </div>
  )
}
