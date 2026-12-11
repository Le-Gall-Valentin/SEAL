/** ACC-05, ADR 0056 (décision 3) : préférences du compte, un objet fermé. */
export type Theme = 'system' | 'light' | 'dark'
export type TextSize = 'small' | 'normal' | 'large'
export type Density = 'comfortable' | 'compact'
export type SendWith = 'enter' | 'ctrlEnter'
export type TimeFormat = 'h24' | 'h12'
export type LockAfterMinutes = 1 | 5 | 15

export interface NotificationPreferences {
  readonly desktop: boolean
  readonly sound: boolean
  /** Masqué par défaut : la notification dit seulement « Nouveau message ». */
  readonly preview: boolean
}

export interface Preferences {
  readonly theme: Theme
  readonly language: 'fr' | 'en'
  readonly textSize: TextSize
  readonly density: Density
  readonly sendWith: SendWith
  readonly timeFormat: TimeFormat
  readonly notifications: NotificationPreferences
  readonly lockAfterMinutes: LockAfterMinutes
}

/** Port de la tranche preferences. */
export interface IPreferencesApi {
  preferences(signal?: AbortSignal): Promise<Preferences>
  /** Remplace l'objet entier ; rend ce que le serveur a enregistré. */
  save(preferences: Preferences): Promise<Preferences>
}
