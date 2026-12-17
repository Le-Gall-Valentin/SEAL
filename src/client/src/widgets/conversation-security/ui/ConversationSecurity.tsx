import { type ReactNode, useId, useRef, useState } from 'react'
import { initialsOf } from '@/entities/account'
import { useContactKeys } from '@/entities/contact'
import { firstNameOf, type Member } from '@/entities/conversation'
import { tintOf } from '@/entities/friend'
import { CopyFingerprintButton, Empreinte, KeyQrButton, useFingerprint } from '@/entities/key'
import { useOwnIdentity } from '@/entities/keyring'
import { useAcceptKeyChange } from '@/features/accept-key-change'
import { ScanFingerprintButton } from '@/features/scan-fingerprint'
import { useVerifyKey } from '@/features/verify-key'
import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { Avatar, CrossIcon, Drawer, KeyIcon } from '@/shared/ui'
import { conversationSecurityMessages } from '../i18n'
import { CheckIcon } from './icons'

interface ConversationSecurityProps {
  /** L'utilisateur de la session, tel que la conversation le connaît (« Votre clé »). */
  readonly you: Member
  /** Le contact dont la clé se compare. */
  readonly contact: Member
  /** Conversation directe : la phrase « Chaque message est chiffré pour … et pour vous » n'est vraie qu'à deux. */
  readonly direct: boolean
  readonly variant: 'aside' | 'drawer'
  readonly open: boolean
  readonly onClose: () => void
}

// Les messages du contact se rejugent sur le changement de version du registre (useConversationMessages).
const REJUDGED_BY_VERSION = () => undefined

/**
 * KEY-51, KEY-52, ADR 0054 (décision 6) : panneau « Sécurité de la conversation » (Securite-Ordinateur) ; aside de
 * 360 px sur ordinateur, tiroir sur tablette, feuille plein écran sur téléphone. La clé comparée est celle en attente
 * quand une nouvelle clé attend (KEY-51), sinon la clé acceptée. Échec fermé : sans empreinte calculée des deux côtés,
 * rien ne s'offre à la vérification.
 */
export function ConversationSecurity({
  you,
  contact,
  direct,
  variant,
  open,
  onClose,
}: ConversationSecurityProps) {
  const t = useMessages(conversationSecurityMessages)
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const key = useContactKeys(you.userId, [contact.userId]).get(contact.userId)
  const theirs = useFingerprint(key?.ikPublic)
  const own = useOwnIdentity(you.userId)
  const mine = useFingerprint(own?.ikPublic)
  const verify = useVerifyKey(you.userId)
  const accept = useAcceptKeyChange(you.userId, REJUDGED_BY_VERSION)
  const [busy, setBusy] = useState(false)
  const name = isolate(firstNameOf(contact.displayName))
  const aside = variant === 'aside'
  const comparable = key !== undefined && theirs !== undefined && mine !== undefined

  const run = (action: (userId: string, shown: Uint8Array) => Promise<boolean>) => {
    if (key === undefined || busy) {
      return
    }
    setBusy(true)
    void action(contact.userId, key.ikPublic)
      .then(
        (done) => {
          // WCAG 2.4.3 : le bouton utilisé disparaît ; le focus revient au titre du panneau.
          if (done) {
            titleRef.current?.focus()
          }
        },
        // A10 : une panne du stockage laisse l'état inchangé ; un nouvel essai reste possible.
        () => undefined,
      )
      .finally(() => {
        setBusy(false)
      })
  }

  const content = (
    <>
      <div className="flex min-h-16 items-center border-b border-line py-2 pr-2 pl-5">
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className="m-0 flex-1 text-[16px] font-bold outline-none"
        >
          {t('title')}
        </h2>
        <button
          type="button"
          aria-label={aside ? t('closePanel') : t('close')}
          onClick={onClose}
          className="grid size-11 place-items-center rounded-[10px] text-ink-2"
        >
          <CrossIcon />
        </button>
      </div>
      <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4.5">
        {direct && (
          <p className="m-0 text-[13px] leading-[1.45] text-ink-3">{t('encryption', { name })}</p>
        )}
        {key?.status === 'changed' && (
          <div
            role="alert"
            className="flex gap-2.5 rounded-[14px] border border-warning-line bg-warning-soft px-3.5 py-3 text-[13px] leading-[1.4]"
          >
            <KeyIcon className="flex-none text-warning" />
            <div className="flex flex-col gap-0.75">
              <strong className="text-warning">{t('changedTitle', { name })}</strong>
              <span className="text-ink-2">{t('changedText', { name })}</span>
            </div>
          </div>
        )}
        <KeyCard
          member={contact}
          title={t('theirKey', { name: isolate(contact.displayName) })}
          action={
            theirs !== undefined && (
              <CopyFingerprintButton
                fingerprint={theirs}
                label={t('copy')}
                className="grid size-9 flex-none place-items-center rounded-[8px] text-ink-2 hover:bg-surface"
              />
            )
          }
        >
          {theirs !== undefined && <Empreinte fingerprint={theirs} size={88} blocks />}
        </KeyCard>
        <KeyCard
          member={you}
          title={t('yourKey')}
          action={
            // KEY-53, ADR 0059 : votre QR, que le contact scanne de son côté.
            mine !== undefined && (
              <KeyQrButton
                userId={you.userId}
                username={you.username}
                fingerprint={mine}
                label={t('showQr')}
                eyebrow={t('title')}
                className="grid size-9 flex-none place-items-center rounded-[8px] text-ink-2 hover:bg-surface"
              />
            )
          }
        >
          {mine !== undefined && <Empreinte fingerprint={mine} size={64} blocks />}
        </KeyCard>
        <p className="m-0 text-[13px] leading-[1.45] text-ink-3">{t('compare', { name })}</p>
        {comparable && (
          // KEY-53, ADR 0059 (décision 6) : un QR qui correspond vérifie par la même mutation que le bouton suivant ;
          // monté tant que les empreintes se comparent, pour que le dialogue annonce la vérification qu'il a faite.
          <ScanFingerprintButton
            contact={{
              userId: contact.userId,
              fingerprint: theirs,
              firstName: firstNameOf(contact.displayName),
            }}
            onVerify={() => verify(contact.userId, key.ikPublic)}
            available={key.status !== 'verified'}
            disabled={busy}
          />
        )}
        {comparable && key.status !== 'verified' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              run(verify)
            }}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-accent text-[14.5px] font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-55"
          >
            <CheckIcon />
            {t('markVerified')}
          </button>
        )}
        {comparable && key.status === 'changed' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              run(accept)
            }}
            className="-mt-2 h-11 rounded-[10px] text-[14px] font-semibold text-ink-2 disabled:opacity-55"
          >
            {t('acceptUnverified')}
          </button>
        )}
      </div>
    </>
  )

  if (aside) {
    return (
      <aside
        aria-labelledby={titleId}
        className="flex w-90 flex-none flex-col border-l border-line bg-surface"
      >
        {content}
      </aside>
    )
  }
  return (
    <Drawer open={open} onClose={onClose} titleId={titleId}>
      {content}
    </Drawer>
  )
}

/** Carte d'une clé de Securite-Ordinateur : avatar de 32 px, titre, identifiant, puis l'empreinte. */
function KeyCard({
  member,
  title,
  action,
  children,
}: {
  readonly member: Member
  readonly title: string
  readonly action?: ReactNode
  readonly children: ReactNode
}) {
  const titleId = useId()
  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-[14px] bg-sunken px-4 py-3.5 inset-ring inset-ring-line"
    >
      <div className="flex items-center gap-2.5">
        <Avatar initials={initialsOf(member.displayName)} tint={tintOf(member.userId)} size={32} />
        <span className="flex min-w-0 flex-1 flex-col">
          <strong id={titleId} className="truncate text-[14px]">
            {title}
          </strong>
          <span className="truncate font-mono text-[12px] text-ink-3">@{member.username}</span>
        </span>
        {action}
      </div>
      {children}
    </div>
  )
}
