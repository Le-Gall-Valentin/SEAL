// API publique de l'entité preferences (ADR 0012).
export type {
  Density,
  IPreferencesApi,
  LockAfterMinutes,
  NotificationPreferences,
  Preferences,
  SendWith,
  TextSize,
  Theme,
  TimeFormat,
} from './api/IPreferencesApi'
export { preferencesApi } from './api/preferencesApi'
export { DEFAULT_PREFERENCES } from './model/defaults'
export { PreferencesApiProvider, usePreferencesApi } from './model/preferencesPort'
export { PREFERENCES_QUERY_KEY, usePreferences } from './model/usePreferences'
export { CurrentPreferencesProvider, useCurrentPreferences } from './model/currentPreferences'
export type { InvitationPolicy, IPrivacyApi, Privacy } from './api/IPrivacyApi'
export { privacyApi } from './api/privacyApi'
export { PrivacyApiProvider, usePrivacyApi } from './model/privacyPort'
export { PRIVACY_QUERY_KEY, usePrivacy } from './model/usePrivacy'
export { CurrentPrivacyProvider, DEFAULT_PRIVACY, useCurrentPrivacy } from './model/currentPrivacy'
