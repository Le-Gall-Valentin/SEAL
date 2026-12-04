import type { ContactEntry, ObservedKey } from '@/shared/crypto'

/** KEY-50, KEY-51 : premier contact, clé connue, ou nouvelle clé qui attend l'acceptation. */
export type Verdict = 'first' | 'known' | 'changed'

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

function copy(key: ObservedKey): ObservedKey {
  return { certSerial: Uint8Array.from(key.certSerial), ikPublic: Uint8Array.from(key.ikPublic) }
}

/**
 * ADR 0052 (décision 2) : le verdict d'une clé vue sous un certificat révoqué depuis, dans une opération signée à `at`
 * (journal de groupe), sans rien écrire. Un contact inconnu est un premier contact ; l'IK acceptée, ou acceptée
 * auparavant, est connue ; une IK jamais vue d'un contact rencontré après `at` est acceptée, puisqu'il ne pouvait pas la
 * connaître ; sinon, elle a changé.
 */
export function judgeHistoric(
  entry: ContactEntry | undefined,
  seen: ObservedKey,
  at: number,
): Verdict {
  if (entry === undefined) {
    return 'first'
  }
  if (
    sameBytes(entry.ikPublic, seen.ikPublic) ||
    entry.formerIkPublics.some((ik) => sameBytes(ik, seen.ikPublic)) ||
    entry.firstSeenAt > at
  ) {
    return 'known'
  }
  return 'changed'
}

/**
 * KEY-50, KEY-51 : l'entrée du registre de `ownerId` après l'observation de `seen` pour `userId`, et son verdict.
 * - Premier contact : enregistré tel quel (confiance au premier usage).
 * - Même IK que l'acceptée : connue ; un nouveau numéro de série (réémission, KEY-33) la suit.
 * - Autre IK : elle attend l'acceptation dans `pending`, sans toucher à l'IK acceptée.
 */
export function observe(
  ownerId: string,
  userId: string,
  entry: ContactEntry | undefined,
  seen: ObservedKey,
  now: number,
  formerAllowed = false,
): { readonly entry: ContactEntry; readonly verdict: Verdict } {
  if (entry === undefined) {
    return {
      entry: {
        ownerId,
        userId,
        ...copy(seen),
        firstSeenAt: now,
        verifiedAt: null,
        pending: null,
        formerIkPublics: [],
      },
      verdict: 'first',
    }
  }
  if (sameBytes(entry.ikPublic, seen.ikPublic)) {
    return {
      entry: sameBytes(entry.certSerial, seen.certSerial)
        ? entry
        : { ...entry, certSerial: Uint8Array.from(seen.certSerial) },
      verdict: 'known',
    }
  }
  // KEY-34 : une IK acceptée auparavant a signé l'historique d'avant une réinitialisation ; connue sous un certificat
  // révoqué depuis seulement (`formerAllowed`), rien ne change. Sous un certificat valide, c'est un retour en arrière.
  if (formerAllowed && entry.formerIkPublics.some((ik) => sameBytes(ik, seen.ikPublic))) {
    return { entry, verdict: 'known' }
  }
  const pending =
    entry.pending !== null && sameBytes(entry.pending.ikPublic, seen.ikPublic)
      ? { ...entry.pending, certSerial: Uint8Array.from(seen.certSerial) }
      : { ...copy(seen), seenAt: now }
  return { entry: { ...entry, pending }, verdict: 'changed' }
}

/**
 * KEY-51 : l'utilisateur accepte la nouvelle clé qu'on lui a montrée (`shown`) ; elle remplace l'acceptée, et la
 * vérification est à refaire. Une autre clé arrivée depuis reste en attente : l'entrée est rendue telle quelle.
 */
export function accept(entry: ContactEntry, shown: Uint8Array): ContactEntry {
  if (entry.pending === null || !sameBytes(entry.pending.ikPublic, shown)) {
    return entry
  }
  return {
    ...entry,
    ...copy(entry.pending),
    verifiedAt: null,
    pending: null,
    formerIkPublics: [...entry.formerIkPublics, Uint8Array.from(entry.ikPublic)],
  }
}

/** KEY-51 : l'envoi est bloqué si le contact était vérifié et que sa clé a changé sans acceptation. */
export function sendBlocked(entry: ContactEntry | undefined): boolean {
  return entry !== undefined && entry.verifiedAt !== null && entry.pending !== null
}
