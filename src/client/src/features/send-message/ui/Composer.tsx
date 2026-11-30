import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { useMessages } from '@/shared/i18n'
import { isolate, useClock } from '@/shared/lib'
import { LockIcon } from '@/shared/ui'
import { sendMessageMessages } from '../i18n'
import { checkDraft } from '../model/composerRules'
import type { SendResult } from '../model/sendMessage'

/** SEC-10 : un 429 sans Retry-After lisible vaut une minute, comme ailleurs. */
const DEFAULT_RETRY_SECONDS = 60
/** SEC-01 : la saisie est bornée ; 4 000 points de code tiennent en 8 000 unités UTF-16 au plus, NFD compris. */
const DRAFT_MAX_LENGTH = 16_000

type Failure = Exclude<SendResult, { readonly ok: true }> | { readonly reason: 'too_long' }

interface ComposerProps {
  /** Maquette : « Écrire dans {groupe}… » ou « Écrire à {prénom}… » ; aussi le nom du champ. */
  readonly placeholder: string
  /** CDC 7.5 : scelle et envoie ; rend l'accusé ou la raison du refus. */
  readonly onSend: (body: string) => Promise<SendResult>
  /** KEY-51 : le prénom du contact dont la clé a changé. */
  readonly firstNameOf: (userId: string) => string | undefined
  /** Ordinateur, tablette ou téléphone : l'aide du clavier n'est montrée que sur ordinateur (maquettes). */
  readonly variant: 'large' | 'medium' | 'small'
}

/** Maquettes Conv-Ordinateur (12, 24, 10 px), Conv-Tablette et Conv-Telephone-Fil (10, 12, 8 px). */
const PADDING = { large: 'px-6 pt-3 pb-2.5', medium: 'px-3 pt-2.5 pb-2', small: 'px-3 pt-2.5 pb-2' }

/**
 * CDC 7.5, maquette Conv-Ordinateur : le composeur. Entrée envoie, Maj+Entrée va à la ligne ; un seul envoi à la fois ;
 * le champ, en lecture seule pendant l'envoi, se vide à l'accusé et garde le texte sur un refus (ADR 0048, décisions
 * 2, 7 et 16). Après NOT_FRIENDS, il se désactive (CNV-02) ; après une limite de débit, l'envoi attend l'échéance. Le brouillon ne vit que dans l'état du composant (KEY-41) ; pas de bouton emoji (décision 4).
 */
export function Composer({ placeholder, onSend, firstNameOf, variant }: ComposerProps) {
  const t = useMessages(sendMessageMessages)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const busy = useRef(false)
  const clock = useClock()
  // SEC-10, ADR 0048 décision 16 : après rate_limited, l'envoi reste verrouillé jusqu'à l'échéance.
  const [lockedUntil, setLockedUntil] = useState<number | null>(null)
  useEffect(() => {
    if (lockedUntil === null) {
      return undefined
    }
    const timer = setTimeout(
      () => {
        setLockedUntil(null)
      },
      Math.max(0, lockedUntil - clock.now()),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [lockedUntil, clock])
  const closed = failure?.reason === 'not_friends'
  const ready = !closed && !sending && lockedUntil === null && checkDraft(draft) !== 'empty'

  const submit = async () => {
    if (busy.current || closed || lockedUntil !== null) {
      return
    }
    const check = checkDraft(draft)
    if (check === 'empty') {
      return
    }
    if (check === 'too_long') {
      setFailure({ reason: 'too_long' })
      return
    }
    busy.current = true
    setSending(true)
    setFailure(null)
    try {
      const result = await onSend(draft)
      if (result.ok) {
        setDraft('')
      } else {
        setFailure(result)
        if (result.reason === 'rate_limited') {
          setLockedUntil(clock.now() + (result.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS) * 1000)
        }
      }
    } catch {
      // A10 : une erreur inattendue (stockage, accusé illisible) refuse l'envoi, le texte gardé.
      setFailure({ ok: false, reason: 'refused', code: 'UNEXPECTED' })
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }
  const message = (current: Failure): string => {
    switch (current.reason) {
      case 'too_long':
        return t('tooLong')
      case 'key_unavailable':
        return t('keyUnavailable')
      case 'key_change_unaccepted':
        return t('keyChangeUnaccepted', { name: isolate(firstNameOf(current.userId) ?? '') })
      case 'not_friends':
        return t('notFriends')
      case 'rate_limited':
        return t('rateLimited', {
          seconds: String(current.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS),
        })
      case 'network':
        return t('network')
      case 'refused':
      case 'identity_replaced':
        return t('refused')
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      className={`flex-none border-t border-line bg-surface ${PADDING[variant]}`}
    >
      <div className="flex items-end gap-1.5">
        <label className="flex min-h-11 min-w-0 flex-1 items-center rounded-[22px] bg-sunken px-3.5 py-2.5 inset-ring inset-ring-line focus-within:ring-3 focus-within:ring-focus-glow focus-within:inset-ring-accent">
          <textarea
            rows={1}
            value={draft}
            maxLength={DRAFT_MAX_LENGTH}
            disabled={closed}
            readOnly={sending}
            aria-busy={sending}
            aria-label={placeholder}
            placeholder={placeholder}
            autoComplete="off"
            onChange={(event) => {
              setDraft(event.target.value)
              if (failure !== null && failure.reason !== 'not_friends') {
                setFailure(null)
              }
            }}
            onKeyDown={onKeyDown}
            className="block field-sizing-content max-h-40 min-h-6 w-full min-w-0 resize-none bg-transparent text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 disabled:cursor-not-allowed"
          />
        </label>
        <button
          type="submit"
          aria-label={t('send')}
          disabled={!ready}
          className={`grid size-11 flex-none place-items-center rounded-full ${
            ready ? 'bg-accent text-on-accent hover:bg-accent-hover' : 'bg-accent-soft-2 text-ink-3'
          }`}
        >
          <SendIcon />
        </button>
      </div>
      {failure !== null && (
        <p role="alert" className="m-0 mt-2 px-2 text-[12.5px] leading-[1.4] text-danger">
          {message(failure)}
        </p>
      )}
      <div className="mt-1.5 flex justify-between gap-3 px-2 text-[11px] text-ink-3">
        <span className="inline-flex items-center gap-1">
          <LockIcon size={12} />
          {t('encrypted')}
        </span>
        {variant === 'large' && <span>{t('keyboardHint')}</span>}
      </div>
    </form>
  )
}

function SendIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 19V5.5M6.5 11L12 5.5l5.5 5.5" />
    </svg>
  )
}
