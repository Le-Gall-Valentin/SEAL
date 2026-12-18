import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { useCurrentPreferences } from '@/entities/preferences'
import { useMessages } from '@/shared/i18n'
import { isolate, useTimedRelease } from '@/shared/lib'
import { LockIcon } from '@/shared/ui'
import { sendMessageMessages } from '../i18n'
import { checkDraft } from '../model/composerRules'
import type { QueuedMessage } from '../model/offlineQueue'
import type { ComposeOutcome } from '../model/useConversationSend'
import { DEFAULT_RETRY_SECONDS } from '../model/sendMessage'
import { ComposerAlert, type Failure } from './ComposerAlert'

/** SEC-01 : la saisie est bornée ; 4 000 points de code tiennent en 8 000 unités UTF-16 au plus, NFD compris. */
const DRAFT_MAX_LENGTH = 16_000

interface ComposerProps {
  /** Maquette : « Écrire dans {groupe}… » ou « Écrire à {prénom}… » ; aussi le nom du champ. */
  readonly placeholder: string
  /** CDC 7.5 : scelle et envoie, ou met en file hors ligne (MSG-10) ; rend l'accusé, la file ou la raison du refus. */
  readonly onSend: (body: string) => Promise<ComposeOutcome>
  /** CNV-09 : appelé à chaque saisie d'un texte non vide ; le signal se limite lui-même (3 s). */
  readonly onTyping?: (() => void) | undefined
  /** KEY-51 : le prénom du contact dont la clé a changé. */
  readonly firstNameOf: (userId: string) => string | undefined
  /** Ordinateur, tablette ou téléphone : l'aide du clavier n'est montrée que sur ordinateur (maquettes). */
  readonly variant: 'large' | 'medium' | 'small'
  /**
   * GRP-13, ADR 0051 (décision 11) : la raison pour laquelle rien ne peut partir (groupe à l'intégrité compromise), ou
   * le membre dont la clé changée attend l'acceptation (ADR 0052, décision 3) ; le champ est alors désactivé et montre
   * la raison à la place de l'invite.
   */
  readonly blocked?: string | { readonly keyChangedFor: string } | undefined
  /**
   * MSG-10, ADR 0056 (décision 27) : un message de la file refusé à la reprise ; dès que le champ est vide, son texte y
   * revient avec la raison du refus, puis `onRestored` le retire de la file.
   */
  readonly restore?: Pick<QueuedMessage, 'localId' | 'body' | 'failure'> | undefined
  readonly onRestored?: ((localId: string) => void) | undefined
}

/** Maquettes Conv-Ordinateur (12, 24, 10 px), Conv-Tablette et Conv-Telephone-Fil (10, 12, 8 px). */
const PADDING = { large: 'px-6 pt-3 pb-2.5', medium: 'px-3 pt-2.5 pb-2', small: 'px-3 pt-2.5 pb-2' }

/**
 * CDC 7.5, maquette Conv-Ordinateur : le composeur. Entrée envoie, Maj+Entrée va à la ligne ; un seul envoi à la fois ;
 * le champ, en lecture seule pendant l'envoi, se vide à l'accusé et garde le texte sur un refus (ADR 0048, décisions
 * 2, 7 et 16). Après NOT_FRIENDS, il se désactive (CNV-02) ; après une limite de débit, l'envoi attend l'échéance.
 * Le brouillon ne vit que dans l'état du composant (KEY-41) ; pas de bouton emoji (décision 4).
 */
export function Composer({
  placeholder,
  onSend,
  onTyping,
  firstNameOf,
  variant,
  blocked,
  restore,
  onRestored,
}: ComposerProps) {
  const t = useMessages(sendMessageMessages)
  const { sendWith } = useCurrentPreferences()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const busy = useRef(false)
  // ADR 0056 (décision 27) : ajusté au rendu ; un brouillon en cours n'est jamais écrasé, et un composeur bloqué ne
  // reprend rien : sa raison reste lisible, et la bulle garde la sienne.
  const [adopted, setAdopted] = useState<string | null>(null)
  if (
    restore?.failure != null &&
    restore.localId !== adopted &&
    blocked === undefined &&
    draft === '' &&
    !sending
  ) {
    setAdopted(restore.localId)
    setDraft(restore.body)
    setFailure(restore.failure)
  }
  useEffect(() => {
    if (adopted !== null) {
      onRestored?.(adopted)
    }
  }, [adopted, onRestored])
  // SEC-10, ADR 0048 décision 16 : après rate_limited, l'envoi reste verrouillé jusqu'à l'échéance, puis l'alerte part.
  const [lockSeconds, setLockSeconds] = useState<number | null>(null)
  useTimedRelease(lockSeconds, () => {
    setLockSeconds(null)
    setFailure((current) => (current?.reason === 'rate_limited' ? null : current))
  })
  const closed = failure?.reason === 'not_friends' || blocked !== undefined
  // ADR 0052 (décision 3) : le refus existant d'une clé changée (ADR 0048, décision 2), fourni ici et non recopié.
  const blockedText =
    blocked === undefined || typeof blocked === 'string'
      ? blocked
      : t('keyChangeUnaccepted', { name: isolate(firstNameOf(blocked.keyChangedFor) ?? '') })
  const reasonId = useId()
  const ready = !closed && !sending && lockSeconds === null && checkDraft(draft) !== 'empty'

  const submit = async () => {
    if (busy.current || closed || lockSeconds !== null) {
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
          setLockSeconds(result.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS)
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
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {
      return
    }
    // ACC-05 : en mode Ctrl+Entrée (Cmd+Entrée sur Mac), Entrée seule va à la ligne.
    const modified = event.ctrlKey || event.metaKey
    if (sendWith === 'enter' || modified) {
      event.preventDefault()
      void submit()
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
            aria-describedby={blockedText === undefined ? undefined : reasonId}
            placeholder={blockedText ?? placeholder}
            autoComplete="off"
            onChange={(event) => {
              setDraft(event.target.value)
              if (event.target.value.trim() !== '') {
                onTyping?.()
              }
              // CNV-02 : un refus définitif reste ; SEC-10 : l'explication reste tant que le verrou court.
              if (
                failure !== null &&
                failure.reason !== 'not_friends' &&
                !(failure.reason === 'rate_limited' && lockSeconds !== null)
              ) {
                setFailure(null)
              }
            }}
            onKeyDown={onKeyDown}
            className="block field-sizing-content max-h-40 min-h-6 w-full min-w-0 resize-none bg-transparent text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 disabled:cursor-not-allowed"
          />
        </label>
        <SendButton label={t('send')} ready={ready} />
      </div>
      {blockedText !== undefined && (
        // Accessibilité : la raison du blocage s'annonce avec le champ, pas seulement par son invite.
        <span id={reasonId} className="sr-only">
          {blockedText}
        </span>
      )}
      {failure !== null && <ComposerAlert failure={failure} firstNameOf={firstNameOf} />}
      <ComposerFooter
        encrypted={t('encrypted')}
        keyboardHint={
          variant === 'large'
            ? t(sendWith === 'enter' ? 'keyboardHint' : 'keyboardHintCtrl')
            : undefined
        }
      />
    </form>
  )
}

/** Maquette Conv-Ordinateur : le bouton d'envoi, plein quand un texte peut partir. */
function SendButton({ label, ready }: { readonly label: string; readonly ready: boolean }) {
  return (
    <button
      type="submit"
      aria-label={label}
      disabled={!ready}
      className={`grid size-11 flex-none place-items-center rounded-full ${
        ready ? 'bg-accent text-on-accent hover:bg-accent-hover' : 'bg-accent-soft-2 text-ink-3'
      }`}
    >
      <SendIcon />
    </button>
  )
}

/** Maquettes : « chiffré de bout en bout », et l'aide du clavier sur ordinateur seulement. */
function ComposerFooter({
  encrypted,
  keyboardHint,
}: {
  readonly encrypted: string
  readonly keyboardHint: string | undefined
}) {
  return (
    <div className="mt-1.5 flex justify-between gap-3 px-2 text-[11px] text-ink-3">
      <span className="inline-flex items-center gap-1">
        <LockIcon size={12} />
        {encrypted}
      </span>
      {keyboardHint !== undefined && <span>{keyboardHint}</span>}
    </div>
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
