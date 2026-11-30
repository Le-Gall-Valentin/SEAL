import type { MessageView } from './verifyIncoming'

/** États dont l'aperçu dit l'état au lieu du texte (maquette Conv-Ordinateur, ADR 0048 décision 2). */
export type PreviewState =
  'pending' | 'key_changed' | 'signature_invalid' | 'integrity_failed' | 'undecryptable'

/**
 * CNV-04 : l'aperçu d'une ligne de la liste. `warning` : une anomalie de 7.7 (rejeu, trou, heure, destinataires), dont
 * le texte se montre sous l'avertissement ambre, comme dans le fil.
 */
export type Preview =
  | { readonly kind: 'mine'; readonly text: string; readonly warning: boolean }
  | {
      readonly kind: 'theirs'
      readonly name: string | null
      readonly text: string
      readonly warning: boolean
    }
  | { readonly kind: 'state'; readonly state: PreviewState }

/**
 * CNV-04, ADR 0048 (décision 6), maquette Conv-Ordinateur : « Vous : … », « Camille : … » dans un groupe, le texte seul
 * en directe. Échec fermé : en attente, clé modifiée, refusé ou illisible, l'aperçu ne dit que l'état.
 */
export function previewOf(
  view: MessageView,
  me: string,
  group: boolean,
  firstNameOf: (userId: string) => string | undefined,
): Preview {
  switch (view.status) {
    case 'pending':
    case 'key_changed':
    case 'signature_invalid':
    case 'integrity_failed':
    case 'undecryptable':
      return { kind: 'state', state: view.status }
    case 'verified':
    case 'replayed':
    case 'gap':
    case 'clock_skew':
    case 'recipients_mismatch':
      break
  }
  const { senderId, body } = view
  const warning = view.status !== 'verified'
  if (senderId === null || body === null) {
    return { kind: 'state', state: 'pending' }
  }
  if (senderId.toLowerCase() === me.toLowerCase()) {
    return { kind: 'mine', text: body, warning }
  }
  return {
    kind: 'theirs',
    name: group ? (firstNameOf(senderId) ?? null) : null,
    text: body,
    warning,
  }
}
