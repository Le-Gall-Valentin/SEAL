// API publique de la fonctionnalité lock-screen (ACC-05, ADR 0012, ADR 0056 décision 4).
export type { Lock } from './model/lock'
export { LockProvider, useLock } from './model/lock'
export { LockedScreen } from './ui/LockedScreen'
