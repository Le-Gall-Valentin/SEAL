import { defineMessages } from '@/shared/i18n'

// Inscription-Telephone et Identifiant-OAuth : champs de l'identifiant et du nom affiché, « Déjà pris. », suggestions
// et avertissement « Identifiant définitif. » (ADR 0024, point 9 ; ADR 0033).
export const accountMessages = defineMessages({
  fr: {
    username: 'Identifiant',
    available: 'Disponible',
    fromEmail: '· Proposé à partir de votre courriel.',
    taken: 'Déjà pris.',
    invalidUsername: '3 à 20 caractères : minuscules, chiffres, et « . » ou « _ » entre deux.',
    reserved: 'Réservé.',
    suggestions: 'Suggestions :',
    finalTitle: 'Identifiant définitif.',
    finalBody: 'Il ne pourra plus être modifié après la création du compte.',
    displayName: 'Nom affiché',
    displayNameHint: 'Visible par vos amis. Modifiable à tout moment.',
    invalidDisplayName: '1 à 50 caractères, dont un visible au moins.',
  },
  en: {
    username: 'Username',
    available: 'Available',
    fromEmail: '· Suggested from your email.',
    taken: 'Already taken.',
    invalidUsername:
      '3 to 20 characters: lowercase letters, digits, and “.” or “_” between two of them.',
    reserved: 'Reserved.',
    suggestions: 'Suggestions:',
    finalTitle: 'Permanent username.',
    finalBody: 'It cannot be changed once the account is created.',
    displayName: 'Display name',
    displayNameHint: 'Visible to your friends. Can be changed at any time.',
    invalidDisplayName: '1 to 50 characters, at least one of them visible.',
  },
})
