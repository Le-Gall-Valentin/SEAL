import { defineMessages } from '@/shared/i18n'

// Carte Profil de Parametres-Ordinateur ; « Nom affiché enregistré. » validé par Valentin (ADR 0035, point 1).
export const displayNameMessages = defineMessages({
  fr: {
    profile: 'Profil',
    avatarNote: 'Votre avatar reprend les initiales de votre nom affiché.',
    username: 'Identifiant',
    usernameLocked: 'L’identifiant ne peut pas être modifié.',
    save: 'Enregistrer',
    saved: 'Nom affiché enregistré.',
  },
  en: {
    profile: 'Profile',
    avatarNote: 'Your avatar uses the initials of your display name.',
    username: 'Username',
    usernameLocked: 'The username cannot be changed.',
    save: 'Save',
    saved: 'Display name saved.',
  },
})
