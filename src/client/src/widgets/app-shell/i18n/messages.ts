import { defineMessages } from '@/shared/i18n'

// Navigation principale de Parametres-* et Amis-* (ADR 0035, point 3) ; nom accessible de l'entrée Amis avec ses
// invitations : modèle Amis-Tablette (ADR 0038, point 2).
export const appShellMessages = defineMessages({
  fr: {
    mainNav: 'Navigation principale',
    home: 'SEAL',
    conversations: 'Conversations',
    // CNV-04 : nom accessible de l'entrée et de sa pastille, maquettes Conv-Tablette et Amis-Tablette (ADR 0048, d. 17).
    conversationsOne: 'Conversations, 1 non lu',
    conversationsMany: 'Conversations, {count} non lus',
    friends: 'Amis',
    friendsOne: 'Amis, 1 invitation',
    friendsMany: 'Amis, {count} invitations',
    settings: 'Paramètres',
    profile: 'Mon profil',
    // Maquette Etats, « Connexion temps réel » (ADR 0044 décision 6, ADR 0048 décision 3).
    reconnecting: 'Reconnexion…',
    restored: 'Connexion rétablie',
    // MSG-10, maquette Etats « Hors ligne ».
    offline: 'Hors ligne — vos messages partiront à la reconnexion. Gardez cet onglet ouvert.',
  },
  en: {
    mainNav: 'Main navigation',
    home: 'SEAL',
    conversations: 'Conversations',
    conversationsOne: 'Conversations, 1 unread',
    conversationsMany: 'Conversations, {count} unread',
    friends: 'Friends',
    friendsOne: 'Friends, 1 invitation',
    friendsMany: 'Friends, {count} invitations',
    settings: 'Settings',
    profile: 'My profile',
    reconnecting: 'Reconnecting…',
    restored: 'Connection restored',
    offline: 'Offline — your messages will be sent when you reconnect. Keep this tab open.',
  },
})
