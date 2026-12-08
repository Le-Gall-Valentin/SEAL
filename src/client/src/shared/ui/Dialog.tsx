import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react'

interface DialogProps {
  /** Identifiant du titre de la fenêtre. */
  readonly labelledBy: string
  readonly describedBy?: string | undefined
  /** Change à chaque étape : le focus revient à la fenêtre, qui annonce son titre, si l'étape ne le place pas. */
  readonly stepKey?: string | number | undefined
  /**
   * Au-dessus d'un écran (régénération de la clé, KEY-35, ADR 0054 décision 18) : élément `dialog` natif ouvert par
   * `showModal`, voile sur toute la fenêtre, reste de la page inerte ; Échap appelle `onCancel`. Sans lui, la fenêtre
   * est seule sur le fond (ADR 0029).
   */
  readonly modal?: { readonly onCancel: () => void } | undefined
  readonly children: ReactNode
}

/**
 * Fenêtre de dialogue de la maquette (Dialogue-Cle-Recuperation : 500 px, rayon 18, fond --raised, ombre --shadow-3,
 * voile --overlay). Elle est seule sur le fond : rien d'autre n'est focalisable, et Échap ne la ferme pas ; seuls ses
 * boutons la quittent (ADR 0029). Le focus s'y place à l'ouverture et à chaque étape, sauf si son contenu l'a déjà
 * pris.
 */
export function Dialog({ labelledBy, describedBy, stepKey, modal, children }: DialogProps) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    // Un contenu qui place lui-même le focus (premier champ d'une étape) le garde ; sinon, le bouton qui a changé
    // d'étape a disparu et le focus serait sur body.
    if (ref.current !== null && !ref.current.contains(document.activeElement)) {
      ref.current.focus()
    }
  }, [stepKey])
  if (modal !== undefined) {
    return (
      <ModalFrame
        labelledBy={labelledBy}
        describedBy={describedBy}
        onCancel={modal.onCancel}
        frameRef={ref}
      >
        {children}
      </ModalFrame>
    )
  }
  return (
    <div className="flex min-h-screen items-start justify-center bg-overlay px-4 py-10 font-sans text-ink">
      <div
        ref={(element) => {
          ref.current = element
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={`flex w-full flex-col overflow-hidden ${LOOK}`}
      >
        {children}
      </div>
    </div>
  )
}

/** 500 px au plus, rayon 18, fond --raised, ombre --shadow-3 (Dialogue-Cle-Recuperation). */
const LOOK = 'max-w-[500px] rounded-[18px] bg-raised shadow-dialog outline-none'

interface ModalFrameProps {
  readonly labelledBy: string
  readonly describedBy?: string | undefined
  readonly onCancel: () => void
  readonly frameRef: RefObject<HTMLElement | null>
  readonly children: ReactNode
}

/**
 * La même fenêtre en `dialog` natif modal, comme ModalDialog : 40 px du haut, voile --overlay sur tout l'écran. Sans
 * display propre (fermé, il reste caché) ; plus haut que la fenêtre, il défile.
 */
function ModalFrame({ labelledBy, describedBy, onCancel, frameRef, children }: ModalFrameProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  // WCAG 2.4.3 : fermée avant son retrait du document (nettoyage d'un effet de mise en page), la fenêtre rend le focus
  // à l'élément qui l'a ouverte ; fermée après, elle le laisserait sur body.
  useLayoutEffect(() => {
    const element = dialog.current
    if (element !== null && !element.open) {
      element.showModal()
    }
    return () => {
      element?.close()
    }
  }, [])
  return (
    <dialog
      ref={(element) => {
        dialog.current = element
        frameRef.current = element
      }}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      tabIndex={-1}
      className={`m-auto mt-10 w-[calc(100%-32px)] overflow-y-auto p-0 font-sans text-ink backdrop:bg-overlay ${LOOK}`}
      onCancel={(event) => {
        // Échap : la fenêtre ne se ferme que par l'écran, qui sait si l'annulation est sûre.
        event.preventDefault()
        event.stopPropagation()
        onCancel()
      }}
    >
      {children}
    </dialog>
  )
}
