import { defineMessages } from '@/shared/i18n'

// Navigation principale de Parametres-* et Amis-* (ADR 0035, point 3) ; nom accessible de l'entrée Amis avec ses
// invitations : modèle Amis-Tablette (ADR 0038, point 2).
export const appShellMessages = defineMessages({
  fr: {
    mainNav: 'Navigation principale',
    home: 'SEAL',
    conversations: 'Conversations',
    // CNV-04 : nom accessible de l'entrée et de sa pastille, sur le modèle d'Amis (ADR 0048).
    conversationsOne: 'Conversations, 1 message non lu',
    conversationsMany: 'Conversations, {count} messages non lus',
    friends: 'Amis',
    friendsOne: 'Amis, 1 invitation',
    friendsMany: 'Amis, {count} invitations',
    settings: 'Paramètres',
    profile: 'Mon profil',
    // Maquette Etats, « Connexion temps réel » (ADR 0044 décision 6, ADR 0048 décision 3).
    reconnecting: 'Reconnexion…',
    restored: 'Connexion rétablie',
  },
})
