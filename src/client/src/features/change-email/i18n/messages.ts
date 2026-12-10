import { defineMessages } from '@/shared/i18n'

// Carte Courriel de Parametres-Ordinateur ; dialogue validé par Valentin (ADR 0035, point 1) ; refus : textes de
// l'inscription et de Verification-Courriel.
export const emailChangeMessages = defineMessages({
  fr: {
    title: 'Courriel',
    open: 'Changer de courriel',
    step1: 'Étape 1 sur 2',
    step2: 'Étape 2 sur 2',
    addressTitle: 'Changer de courriel',
    addressIntro:
      'Un code de vérification sera envoyé à la nouvelle adresse. Votre courriel actuel reste en place jusqu’à la confirmation.',
    newEmail: 'Nouveau courriel',
    sendCode: 'Envoyer le code',
    codeTitle: 'Saisissez le code',
    codeIntro: 'Nous avons envoyé un code à 6 chiffres à {email}. Il expire dans 10 minutes.',
    code: 'Code de vérification',
    codeBox: 'Chiffre {index} sur 6',
    resend: 'Renvoyer le code',
    // Texte de Verification-Courriel (ADR 0024, point 9).
    sent: 'Code envoyé à {email}.',
    confirm: 'Confirmer',
    changed: 'Courriel changé.',
    invalidEmail: 'Adresse invalide.',
    invalidCode: 'Code incorrect.',
    expired: 'Ce code a expiré. Renvoyez-en un nouveau.',
  },
  en: {
    title: 'Email',
    open: 'Change email',
    step1: 'Step 1 of 2',
    step2: 'Step 2 of 2',
    addressTitle: 'Change email',
    addressIntro:
      'A verification code will be sent to the new address. Your current email stays in place until you confirm.',
    newEmail: 'New email',
    sendCode: 'Send the code',
    codeTitle: 'Enter the code',
    codeIntro: 'We sent a 6-digit code to {email}. It expires in 10 minutes.',
    code: 'Verification code',
    codeBox: 'Digit {index} of 6',
    resend: 'Resend the code',
    sent: 'Code sent to {email}.',
    confirm: 'Confirm',
    changed: 'Email changed.',
    invalidEmail: 'Invalid address.',
    invalidCode: 'Incorrect code.',
    expired: 'This code has expired. Request a new one.',
  },
})
