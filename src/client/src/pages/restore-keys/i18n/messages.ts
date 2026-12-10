import { defineMessages } from '@/shared/i18n'

// Restauration-Appareil, mot pour mot. Confirmation de la réinitialisation, absente de la maquette : ADR 0036, point 3.
export const restoreKeysPageMessages = defineMessages({
  fr: {
    title: 'Restaurer vos clés',
    text: 'Premier passage sur cet appareil : saisissez votre clé de récupération. Votre identité reste la même, vos contacts ne verront aucune alerte.',
    // KEY-35, ADR 0054 (décision 11) : la VDK de cet appareil n'ouvre plus le coffre.
    staleText:
      'Votre clé de récupération a changé depuis votre dernière visite sur cet appareil : saisissez la nouvelle. Votre identité reste la même, vos contacts ne verront aucune alerte.',
    lostTitle: 'Clé de récupération perdue ?',
    lostText:
      'Réinitialiser votre identité crée de nouvelles clés : vos anciens messages deviendront illisibles et vos contacts verront que votre clé a changé.',
    reset: 'Réinitialiser mon identité…',
    confirmTitle: 'Réinitialiser votre identité ?',
    confirmSubtitle: 'Cette action est irréversible.',
    confirmText:
      'Vos anciens messages deviendront illisibles et vos contacts verront que votre clé a changé. Une nouvelle clé de récupération vous sera remise.',
    confirmSubmit: 'Réinitialiser',
  },
  en: {
    title: 'Restore your keys',
    text: 'First visit on this device: enter your recovery key. Your identity stays the same, and your contacts will see no alert.',
    staleText:
      'Your recovery key has changed since your last visit on this device: enter the new one. Your identity stays the same, and your contacts will see no alert.',
    lostTitle: 'Lost your recovery key?',
    lostText:
      'Resetting your identity creates new keys: your old messages will become unreadable and your contacts will see that your key has changed.',
    reset: 'Reset my identity…',
    confirmTitle: 'Reset your identity?',
    confirmSubtitle: 'This cannot be undone.',
    confirmText:
      'Your old messages will become unreadable and your contacts will see that your key has changed. You will be given a new recovery key.',
    confirmSubmit: 'Reset',
  },
})
