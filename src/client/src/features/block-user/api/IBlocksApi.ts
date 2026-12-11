/** FRD-12 : un compte bloqué par le titulaire. */
export interface BlockedUser {
  readonly userId: string
  readonly username: string
  readonly blockedAt: Date
}

/** Port de /api/v1/account/blocks (FRD-12, ADR 0056 décision 6). */
export interface IBlocksApi {
  /** 204 ; idempotent. */
  block(userId: string): Promise<void>
  /** 204 ; idempotent. */
  unblock(userId: string): Promise<void>
  /** Les comptes bloqués, du plus récent au plus ancien. */
  blocked(signal?: AbortSignal): Promise<BlockedUser[]>
}
