/**
 * Gestes qui comptent comme une action de l'utilisateur, écoutés en capture. Le défilement se compte par ses gestes
 * (molette, toucher, clavier, pointeur) et non par `scroll`, que la page émet aussi seule : un élément ajouté en tête
 * d'une liste défilée fait recaler le défilement sans personne devant l'écran (AUTH-52, audit F1). Revenir sur
 * l'onglet compte aussi : `focus` de la fenêtre elle-même (jamais celui qu'un élément reçoit, que le code peut poser)
 * et `visibilitychange` vers visible (ADR 0044).
 */
export const ACTIVITY_EVENTS = [
  'pointerdown',
  'pointermove',
  'keydown',
  'wheel',
  'touchstart',
] as const

/** AUTH-52 : une action prolonge la session au plus une fois par minute ; la garde suit la même fenêtre. */
const RECENT_MS = 60_000

/** ADR 0044 (audit F10) : une rafale d'événements ne lance qu'une tâche par clé, après ce délai. */
export const COALESCE_MS = 250

export interface ActivityGate {
  /**
   * Lance `task` après un court délai de regroupement si l'utilisateur a agi depuis moins d'une minute, page
   * visible ; sinon à sa prochaine action ou à son retour sur l'onglet. Une tâche en attente de même clé est remplacée.
   */
  run(key: string, task: () => void): void
  /** AUTH-52 : l'utilisateur a agi depuis moins d'une minute, page visible ; une requête peut partir maintenant. */
  recent(): boolean
  dispose(): void
}

interface ActivityGateOptions {
  readonly now?: () => number
  readonly visible?: () => boolean
  /** Une action déjà faite, au montage par exemple (ouvrir une conversation est une action de l'utilisateur). */
  readonly actedAt?: number
}

/**
 * AUTH-52, ADR 0043 (point 4), ADR 0044 (décisions 1 et 2) : une requête née d'un événement du serveur, ou la
 * réouverture d'une connexion, ne part qu'après une action récente de l'utilisateur, pour qu'une page laissée ouverte
 * expire même quand ses amis agissent.
 */
export function createActivityGate({
  now = () => Date.now(),
  visible = () => document.visibilityState !== 'hidden',
  actedAt = Number.NEGATIVE_INFINITY,
}: ActivityGateOptions = {}): ActivityGate {
  const pending = new Map<string, () => void>()
  let lastAction = actedAt
  const recent = () => visible() && now() - lastAction < RECENT_MS
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const tasks = [...pending.values()]
    pending.clear()
    tasks.forEach((task) => {
      task()
    })
  }
  const acted = () => {
    lastAction = now()
    // Des tâches qui attendaient une action partent ; celles déjà programmées gardent leur regroupement.
    if (pending.size > 0 && timer === null && visible()) {
      flush()
    }
  }
  // Sans capture : un focus d'élément ne remonte pas jusqu'à la fenêtre, seul celui de la fenêtre arrive ici.
  const windowFocused = (event: FocusEvent) => {
    if (event.target === event.currentTarget) {
      acted()
    }
  }
  const shown = () => {
    if (visible()) {
      acted()
    }
  }
  const options = { capture: true, passive: true }
  for (const type of ACTIVITY_EVENTS) {
    window.addEventListener(type, acted, options)
  }
  window.addEventListener('focus', windowFocused)
  document.addEventListener('visibilitychange', shown)

  return {
    run(key, task) {
      pending.set(key, task)
      if (timer === null && recent()) {
        timer = setTimeout(flush, COALESCE_MS)
      }
    },
    recent,
    dispose() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      pending.clear()
      for (const type of ACTIVITY_EVENTS) {
        window.removeEventListener(type, acted, options)
      }
      window.removeEventListener('focus', windowFocused)
      document.removeEventListener('visibilitychange', shown)
    },
  }
}
