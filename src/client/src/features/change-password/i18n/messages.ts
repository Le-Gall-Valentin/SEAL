import { defineMessages } from '@/shared/i18n'

// Carte Mot de passe de Parametres-Ordinateur ; dialogue validé par Valentin (ADR 0035, point 1).
export const passwordChangeMessages = defineMessages({
  fr: {
    title: 'Mot de passe',
    description: 'Sert à vous connecter. Vos clés restent protégées par votre clé de récupération.',
    open: 'Changer le mot de passe',
    dialogTitle: 'Changer le mot de passe',
    current: 'Mot de passe actuel',
    next: 'Nouveau mot de passe',
    signOut: 'Déconnecter mes autres sessions',
    submit: 'Changer le mot de passe',
    invalidCurrent: 'Mot de passe actuel incorrect.',
    changed: 'Mot de passe changé.',
    // ACC-04, ADR 0055 (décision 6) : carte d'un compte sans mot de passe, Etats-Compte.
    defineDescription: 'Ajoutez un mot de passe pour vous connecter sans fournisseur.',
    define: 'Définir un mot de passe',
  },
  en: {
    title: 'Password',
    description: 'Used to sign in. Your keys stay protected by your recovery key.',
    open: 'Change password',
    dialogTitle: 'Change password',
    current: 'Current password',
    next: 'New password',
    signOut: 'Sign out my other sessions',
    submit: 'Change password',
    invalidCurrent: 'Incorrect current password.',
    changed: 'Password changed.',
    defineDescription: 'Add a password to sign in without a provider.',
    define: 'Set a password',
  },
})
