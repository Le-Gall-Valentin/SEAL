import { useEffect, useRef, useState } from 'react'

/**
 * KEY-52, ADR 0054 (décision 6) : le panneau « Sécurité de la conversation ». Il montre le membre dont les empreintes
 * se comparent, dans la conversation où il a été ouvert : en changer le referme. Un second clic sur la pastille du même
 * membre le referme. WCAG 2.4.3 : fermé, le panneau (aside ou tiroir démonté) rend le focus à la pastille de clé, une
 * fois le reste de l'écran redevenu actif ; remplacé par les infos du groupe, il le laisse où il est.
 */
export function useSecurityPanel(conversationId: string | undefined) {
  const [shown, setShown] = useState<{ conversationId: string; userId: string } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const open = shown !== null && shown.conversationId === conversationId
  const focusOnClose = useRef(false)
  useEffect(() => {
    if (!open && focusOnClose.current) {
      focusOnClose.current = false
      buttonRef.current?.focus()
    }
  }, [open])
  const close = () => {
    focusOnClose.current = true
    setShown(null)
  }
  return {
    open,
    userId: open ? shown.userId : undefined,
    buttonRef,
    /** Ouvre le panneau sur `userId` et rend true ; le referme si c'est déjà lui. */
    compare: (userId: string): boolean => {
      if (conversationId === undefined) {
        return false
      }
      if (open && shown.userId === userId) {
        close()
        return false
      }
      setShown({ conversationId, userId })
      return true
    },
    close,
    /** Sur ordinateur, les infos du groupe prennent sa place : le focus reste où il est. */
    dismiss: () => {
      setShown(null)
    },
  }
}
