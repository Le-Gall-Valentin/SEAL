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

/** KEY-15 : réponse de GET /api/v1/pki/log/sth, date en millisecondes, octets en base64url (PROTOCOL.md 13). */
export interface TreeHeadView {
  readonly treeSize: number
  readonly rootHash: string
  readonly timestamp: number
  readonly signature: string
}

/** KEY-15 : réponse de GET /api/v1/pki/log/inclusion (PROTOCOL.md 13). */
export interface InclusionView {
  readonly leafIndex: number
  readonly treeSize: number
  readonly path: readonly string[]
}

/** Port de la tranche authority (ADR 0024, point 7) : les hooks ne connaissent que lui. */
export interface IAuthorityApi {
  /** KEY-11 : clé de l'Autorité servie, que le client compare à celle qu'il a épinglée. */
  fetchAuthority(signal?: AbortSignal): Promise<AuthorityView>
  /** KEY-13 : liste de révocation servie, dates en millisecondes, à vérifier par shared/crypto (ADR 0049). */
  fetchRevocationList(signal?: AbortSignal): Promise<RevocationListView>
  /** KEY-15 : dernière tête du journal de transparence, à vérifier par shared/crypto (ADR 0059). */
  fetchTreeHead(signal?: AbortSignal): Promise<TreeHeadView>
  /** KEY-15 : preuve d'inclusion dans l'arbre de `treeSize` feuilles ; `undefined` si le certificat n'y est pas (404). */
  fetchInclusion(
    serial: string,
    treeSize: number,
    signal?: AbortSignal,
  ): Promise<InclusionView | undefined>
  /** KEY-15 : preuve de cohérence entre les tailles `from` et `to`. */
  fetchConsistency(from: number, to: number, signal?: AbortSignal): Promise<readonly string[]>
}
