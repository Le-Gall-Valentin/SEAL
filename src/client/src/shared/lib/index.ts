// API publique du segment lib de shared (ADR 0012).
export {
  ApiError,
  ERROR_CODES,
  isMfaRequired,
  isUnauthenticated,
  NetworkError,
  retryAfterMinutes,
  toErrorCode,
} from './apiErrors'
export type { ErrorCode } from './apiErrors'
export { failureOf, isFormFailure } from './failure'
export type { Failure, FormFailure } from './failure'
export { allPages } from './allPages'
export { joinWithOr } from './joinWithOr'
export { normalizeSearch } from './normalizeSearch'
export type { Page } from './page'
export { isolate } from './isolate'
export { equalBytes } from './equalBytes'
export { useDebouncedValue } from './useDebouncedValue'
export { ACTIVITY_EVENTS, COALESCE_MS, createActivityGate } from './activityGate'
export type { ActivityGate } from './activityGate'
export { useRetryAfterLock } from './useRetryAfterLock'
export { useTimedRelease } from './useTimedRelease'
export { useSubmitGuard } from './useSubmitGuard'
export type { SubmitGuard } from './useSubmitGuard'
export { createPort } from './createPort'
export { useMounted } from './useMounted'
export { ClockProvider, useClock } from './clock'
export { useNow } from './useNow'
export type { Clock } from './clock'
export { withLock } from './withLock'
export { downloadText } from './downloadText'
export { requestNotificationPermission } from './desktopNotifications'
export { playChime } from './chime'
export { useReplaceSettings } from './useReplaceSettings'
export type { SettingsFailure } from './useReplaceSettings'
export { announceSettingsSaved, useSettingsSync } from './settingsSync'
export { useHeldLock } from './useHeldLock'
export { CODE_LENGTH, EMPTY_CODE, enterDigits, isCodeComplete } from './codeDigits'
export { LARGE_SCREEN, useMediaQuery, WIDE_SCREEN } from './useMediaQuery'
export { useMountedActivityGate } from './useMountedActivityGate'
export { type Listened, WINDOW_EVENTS } from './windowEvents'
export {
  expectReauthReturn,
  forgetReauthReturn,
  isReauthReturnPending,
  isScreenLocked,
  rememberScreenLock,
} from './screen-lock/screenLock'
export { useFocusAfterClose } from './useFocusAfterClose'
