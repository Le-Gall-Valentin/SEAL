import { defineMessages } from '@/shared/i18n'

// Connexion-Ordinateur, Connexion-Tablette et Connexion-Telephone ; confirmation après une réinitialisation
// (ADR 0024, point 9).
export const loginPageMessages = defineMessages({
  fr: {
    title: 'Connexion',
    subtitle: 'Heureux de vous revoir.',
    noAccount: 'Pas encore de compte ?',
    createAccount: 'Créer un compte',
    passwordSaved: 'Mot de passe enregistré. Connectez-vous avec le nouveau.',
  },
  en: {
    title: 'Sign in',
    subtitle: 'Good to see you again.',
    noAccount: 'No account yet?',
    createAccount: 'Create an account',
    passwordSaved: 'Password saved. Sign in with the new one.',
  },
})
