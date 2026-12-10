import { defineMessages } from '@/shared/i18n'

// Connexion-Ordinateur, Connexion-Tablette et Connexion-Telephone.
export const loginMessages = defineMessages({
  fr: {
    login: 'Identifiant ou courriel',
    password: 'Mot de passe',
    forgotPassword: 'Mot de passe oublié ?',
    submit: 'Se connecter',
    invalidCredentials: 'Identifiant ou mot de passe incorrect.',
    resetHint: 'Vous pouvez aussi réinitialiser votre mot de passe.',
  },
  en: {
    login: 'Username or email',
    password: 'Password',
    forgotPassword: 'Forgot password?',
    submit: 'Sign in',
    invalidCredentials: 'Incorrect username or password.',
    resetHint: 'You can also reset your password.',
  },
})
