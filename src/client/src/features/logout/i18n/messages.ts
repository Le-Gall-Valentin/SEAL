import { defineMessages } from '@/shared/i18n'

// Parametres-Ordinateur, Parametres-Tablette et Parametres-Telephone ; Dialogue-Effacer-Cles (KEY-42, ADR 0054).
export const logoutMessages = defineMessages({
  fr: {
    logout: 'Se déconnecter',
    eraseKeys: 'Se déconnecter et effacer les clés de cet appareil',
    eraseTitle: 'Effacer les clés de cet appareil ?',
    eraseText:
      'Vos clés seront supprimées de cet appareil. Pour relire vos messages ici, il vous faudra votre clé de récupération.',
    eraseFailed: 'Les clés n’ont pas pu être effacées. Réessayez.',
    eraseSubmit: 'Effacer et se déconnecter',
    // ADR 0054 (décision 19), texte validé par Valentin le 2026-12-07.
    eraseWaiting: 'Fermez vos autres onglets SEAL pour terminer l’effacement.',
  },
  en: {
    logout: 'Sign out',
    eraseKeys: 'Sign out and erase this device’s keys',
    eraseTitle: 'Erase this device’s keys?',
    eraseText:
      'Your keys will be deleted from this device. To read your messages here again, you will need your recovery key.',
    eraseFailed: 'The keys could not be erased. Try again.',
    eraseSubmit: 'Erase and sign out',
    eraseWaiting: 'Close your other SEAL tabs to finish erasing.',
  },
})
