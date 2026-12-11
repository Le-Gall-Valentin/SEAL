import type { NotificationPreferences } from '@/entities/preferences'

/** Ce que la règle lit et fait hors d'elle : navigateur, son, et texte vérifié du message. */
export interface NotifierDeps {
  readonly visible: () => boolean
  readonly permission: () => NotificationPermission | 'unsupported'
  readonly show: (title: string, options: NotificationOptions) => void
  readonly chime: () => void
  /** Texte du dernier message de la conversation, seulement s'il est vérifié (7.7) ; `null` sinon. */
  readonly previewText: (conversationId: string) => Promise<string | null>
  readonly newMessage: string
  /**
   * ADR 0056 (décision 4) : SEAL verrouillé, aucun texte ne sort, même aperçu affiché. Relu après l'ouverture : un
   * verrou posé pendant le déchiffrement l'emporte.
   */
  readonly isLocked: () => boolean
}

/**
 * ACC-05, ADR 0056 : un message d'un autre arrive, SEAL en arrière-plan. « Son » joue un bref signal ; « Notifications
 * du bureau », permission accordée, affiche « SEAL » et « Nouveau message », ou le texte vérifié si l'aperçu est
 * affiché. Échec fermé : un message non vérifié ou illisible ne montre que « Nouveau message ».
 */
export async function notifyIncoming(
  deps: NotifierDeps,
  preferences: NotificationPreferences,
  conversationId: string,
): Promise<void> {
  if (deps.visible()) {
    return
  }
  if (preferences.sound) {
    deps.chime()
  }
  if (!preferences.desktop || deps.permission() !== 'granted') {
    return
  }
  const opened =
    preferences.preview && !deps.isLocked()
      ? await deps.previewText(conversationId).catch(() => null)
      : null
  const text = deps.isLocked() ? null : opened
  deps.show('SEAL', { body: text ?? deps.newMessage, tag: conversationId, icon: '/favicon.svg' })
}
