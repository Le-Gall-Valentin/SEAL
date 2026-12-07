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
  },
})
