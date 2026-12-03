/** Réponse de GET /api/v1/pki/ca (PROTOCOL.md 4.1) : octets en base64url, empreinte en hexadécimal majuscule. */
export interface AuthorityView {
  readonly publicKey: string
  readonly keyId: string
  readonly fingerprint: string
}

/** KEY-13 : réponse de GET /api/v1/pki/crl, dates en millisecondes, octets en base64url (PROTOCOL.md 9). */
export interface RevocationListView {
  readonly issuedAt: number
  readonly nextUpdate: number
  readonly revoked: readonly {
    readonly serial: string
    readonly revokedAt: number
    readonly reason: number
  }[]
  readonly signature: string
}

/** Port de la tranche authority (ADR 0024, point 7) : les hooks ne connaissent que lui. */
export interface IAuthorityApi {
  /** KEY-11 : clé de l'Autorité servie, que le client compare à celle qu'il a épinglée. */
  fetchAuthority(signal?: AbortSignal): Promise<AuthorityView>
  /** KEY-13 : liste de révocation servie, dates en millisecondes, à vérifier par shared/crypto (ADR 0049). */
  fetchRevocationList(signal?: AbortSignal): Promise<RevocationListView>
}
