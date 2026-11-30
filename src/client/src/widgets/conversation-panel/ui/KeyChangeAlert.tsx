import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { conversationPanelMessages } from '../i18n'

/**
 * KEY-51, ADR 0048 décision 11, maquette Conv-Ordinateur : en tête du fil, l'alerte d'un membre dont une nouvelle clé
 * attend l'acceptation. « Comparer les empreintes » attend KEY-52 (P1).
 */
export function KeyChangeAlert({ name }: { readonly name: string }) {
  const t = useMessages(conversationPanelMessages)
  return (
    <div
      role="alert"
      className="mx-4 mt-3 flex flex-none gap-3 rounded-[14px] border border-warning-line bg-warning-soft px-3.5 py-3 text-[13px] leading-[1.4] text-ink-2"
    >
      <KeyIcon />
      <div>{t('keyReset', { name: isolate(name) })}</div>
    </div>
  )
}

function KeyIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none text-warning"
    >
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8.5-8.5M16.5 6.5L19 9M14 9l2 2" />
    </svg>
  )
}
