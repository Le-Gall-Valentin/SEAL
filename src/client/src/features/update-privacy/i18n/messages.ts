import { defineMessages } from '@/shared/i18n'

// ACC-06 : textes de l'ADR 0056 (point 5), absents de la maquette et à y ajouter.
export const privacyMessages = defineMessages({
  fr: {
    invitations: 'Invitations',
    whoCanInvite: 'Qui peut vous inviter',
    everyone: 'Tout le monde',
    nobody: 'Personne',
    readReceipts: 'Accusés de lecture',
    readReceiptsHelp: 'Vos contacts voient quand vous avez lu leurs messages.',
    typing: 'Indicateur de frappe',
    typingHelp: 'Vos contacts voient quand vous écrivez.',
  },
  en: {
    invitations: 'Invitations',
    whoCanInvite: 'Who can invite you',
    everyone: 'Everyone',
    nobody: 'Nobody',
    readReceipts: 'Read receipts',
    readReceiptsHelp: 'Your contacts see when you have read their messages.',
    typing: 'Typing indicator',
    typingHelp: 'Your contacts see when you are typing.',
  },
})
