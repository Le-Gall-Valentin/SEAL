/** Ce que le jugement d'une réinitialisation lit ; chaque lecture se remplace dans les tests. */
export interface IdentityResetDeps {
  /** Le numéro de série du certificat de l'appareil, en base64url (MSG-24). */
  readonly ownSerial: () => Promise<string | undefined>
  /** Le numéro de série du certificat que le serveur sert pour le compte. */
  readonly servedSerial: () => Promise<string | undefined>
  /** Vrai si l'Autorité épinglée a signé le certificat servi, valide maintenant, pour ce compte (KEY-06). */
  readonly servedVerified: () => Promise<boolean>
  /** La date de révocation d'un numéro de série dans la liste de révocation vérifiée (KEY-13), ou `null`. */
  readonly revokedAt: (serial: string) => Promise<number | null>
}

/**
 * KEY-34, ADR 0061 (décision 11) : la clé servie diffère de celle de l'appareil parce que l'identité a été réinitialisée
 * ailleurs, et non substituée par le serveur (16.1), si l'Autorité épinglée signe le nouveau certificat et si la liste
 * de révocation vérifiée porte l'ancien. Échoue fermé : une panne, ou un doute, dit « non attestée ».
 */
export async function resetConfirmed(deps: IdentityResetDeps): Promise<boolean> {
  try {
    const own = await deps.ownSerial()
    const served = await deps.servedSerial()
    if (own === undefined || served === undefined || served === own) {
      return false
    }
    if (!(await deps.servedVerified())) {
      return false
    }
    return (await deps.revokedAt(own)) !== null
  } catch {
    return false
  }
}
