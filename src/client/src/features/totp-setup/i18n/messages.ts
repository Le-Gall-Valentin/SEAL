import { defineMessages } from '@/shared/i18n'

// Dialogue-2FA ; désactivation et régénération : ADR 0055 (décision 6), textes à ajouter à la maquette.
export const totpSetupMessages = defineMessages({
  fr: {
    step1: 'Étape 1 sur 2',
    step2: 'Étape 2 sur 2',
    enableTitle: 'Activer la double authentification',
    scan: 'Scannez ce code QR avec votre application d’authentification.',
    qr: 'Code QR de configuration',
    orKey: 'Ou saisissez cette clé :',
    keyLabel: 'Clé de configuration {key}',
    copyKey: 'Copier la clé',
    parameters: 'TOTP · 6 chiffres · 30 s',
    code: 'Code affiché par l’application',
    codeBox: 'Chiffre {index} sur 6',
    verifyAndEnable: 'Vérifier et activer',
    cancel: 'Annuler',
    codesTitle: 'Codes de secours',
    enabled: 'Double authentification activée.',
    keepCodes:
      'Conservez ces codes en lieu sûr. Chacun permet une connexion si vous perdez votre téléphone. Ils ne seront plus affichés.',
    download: 'Télécharger (.txt)',
    copy: 'Copier',
    saved: 'J’ai enregistré mes codes',
    disableTitle: 'Désactiver la double authentification ?',
    disableCode: 'Code de l’application ou code de secours',
    disable: 'Désactiver',
    regenerateText: 'Les anciens codes ne fonctionneront plus.',
    regenerate: 'Régénérer',
    invalidCode: 'Code incorrect.',
    // ADR 0055 (décision 14) : texte à ajouter à la maquette.
    qrExpired: 'Ce code QR a expiré : scannez le nouveau.',
    fileName: 'seal-codes-de-secours.txt',
  },
})
