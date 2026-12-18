/** ADR 0024, point 5 : adresses des écrans ; le serveur renvoie le client pour chacune. */
export const ROUTES = {
  HOME: '/',
  LOGIN: '/connexion',
  REGISTER: '/inscription',
  VERIFY_EMAIL: '/verification-courriel',
  FORGOT_PASSWORD: '/mot-de-passe/oublie',
  // ADR 0022 : adresse du lien envoyé par courriel.
  RESET_PASSWORD: '/mot-de-passe/nouveau',
  // AUTH-32, ADR 0032 (point 4) : Identifiant-OAuth, où le serveur renvoie après un premier passage.
  CHOOSE_USERNAME: '/inscription/identifiant',
  // ACC-01 à ACC-03, ADR 0034 et 0035 : Paramètres, où revient aussi une ré-authentification OAuth.
  SETTINGS: '/parametres',
  // AUTH-24, ADR 0055 (décision 3) : Verification-2FA, pour la session qui attend le code TOTP.
  TWO_FACTOR: '/double-authentification',
  // ADR 0038 (point 5) : écran Amis ; l'onglet Invitations est un paramètre de requête.
  FRIENDS: '/amis',
} as const

/**
 * ADR 0035 : sous-page des paramètres ouverte sur téléphone (`/parametres?section=compte`), que le serveur ignore ; la
 * navigation principale s'y retire, comme dans Parametres-Telephone-Preferences. « Compte » (P0), puis « Sécurité »
 * (ADR 0054, décision 5). Sur ordinateur et tablette, la même adresse choisit la section affichée.
 */
export const SETTINGS_SECTION_PARAM = 'section'

export type SettingsSection =
  'compte' | 'securite' | 'confidentialite' | 'preferences' | 'zone-dangereuse'

const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  'compte',
  'securite',
  'confidentialite',
  'preferences',
  'zone-dangereuse',
]

/** La sous-page de l'adresse, une règle pour la coque et pour la page : toute autre valeur, ou aucune, n'en est pas. */
export function settingsSectionOf(params: URLSearchParams): SettingsSection | null {
  const section = params.get(SETTINGS_SECTION_PARAM)
  return SETTINGS_SECTIONS.find((known) => known === section) ?? null
}

/** L'adresse de la sous-page Compte. */
export const SETTINGS_ACCOUNT = `/parametres?${SETTINGS_SECTION_PARAM}=compte`

/** L'adresse de la section Sécurité (ADR 0054, décision 5). */
export const SETTINGS_SECURITY = `/parametres?${SETTINGS_SECTION_PARAM}=securite`

/** L'adresse de la section Confidentialité (ACC-06, FRD-12, ADR 0056). */
export const SETTINGS_PRIVACY = `/parametres?${SETTINGS_SECTION_PARAM}=confidentialite`

/** L'adresse de la section Préférences (ACC-05, ADR 0056). */
export const SETTINGS_PREFERENCES = `/parametres?${SETTINGS_SECTION_PARAM}=preferences`

/** L'adresse de la section Zone dangereuse (ACC-07, ADR 0055). */
export const SETTINGS_DANGER = `/parametres?${SETTINGS_SECTION_PARAM}=zone-dangereuse`

/** ADR 0038 (point 5) : onglet de l'écran Amis, `?onglet=invitations` ; absent, l'onglet Amis. */
const FRIENDS_TAB_PARAM = 'onglet'

export type FriendsTab = 'amis' | 'invitations'

export function friendsTabOf(params: URLSearchParams): FriendsTab {
  return params.get(FRIENDS_TAB_PARAM) === 'invitations' ? 'invitations' : 'amis'
}

export const FRIENDS_INVITATIONS = `${ROUTES.FRIENDS}?${FRIENDS_TAB_PARAM}=invitations`

/** ADR 0041 (point 1) : conversation ouverte, `/?conversation={id}` ; le serveur ne voit que `/`. */
const CONVERSATION_PARAM = 'conversation'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u

/** L'adresse d'une conversation. */
export function conversationPath(id: string): string {
  return `${ROUTES.HOME}?${CONVERSATION_PARAM}=${encodeURIComponent(id)}`
}

/**
 * ADR 0061 (décision 10) : l'état d'historique d'un fil ouvert depuis la liste ; « Retour » y revient alors par
 * l'historique, sans ajouter d'entrée que le retour du système rouvrirait.
 */
export const OPENED_FROM_LIST = { fromList: true } as const

/** ADR 0061 (décision 10) : vrai si l'entrée d'historique a été ouverte depuis la liste. */
export function openedFromList(state: unknown): boolean {
  return (
    typeof state === 'object' && state !== null && 'fromList' in state && state.fromList === true
  )
}

/** La conversation de l'adresse ; un identifiant mal formé est ignoré, comme une valeur d'onglet inconnue. */
export function conversationIdOf(params: URLSearchParams): string | null {
  const id = params.get(CONVERSATION_PARAM)
  return id !== null && UUID.test(id) ? id : null
}
