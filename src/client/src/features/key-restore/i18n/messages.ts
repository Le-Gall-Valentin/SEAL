import { defineMessages } from '@/shared/i18n'

// Restauration-Appareil, mot pour mot ; refus absents de la maquette : ADR 0029, point 5.
export const keyRestoreMessages = defineMessages({
  fr: {
    label: 'Clé de récupération',
    groupBox: 'Groupe {index} sur 8',
    hint: '32 caractères en 8 groupes de 4, sans I, L, O ni U.',
    submit: 'Restaurer mes clés',
    localOnly: 'Le déchiffrement se fait ici : votre clé n’est jamais envoyée au serveur.',
    wrongKey: 'Cette clé de récupération ne correspond pas à votre coffre.',
    invalidVault:
      'Le coffre reçu du serveur est invalide : vos clés n’ont pas été restaurées. Prévenez l’administrateur du serveur.',
  },
  en: {
    label: 'Recovery key',
    groupBox: 'Group {index} of 8',
    hint: '32 characters in 8 groups of 4, without I, L, O or U.',
    submit: 'Restore my keys',
    localOnly: 'Decryption happens here: your key is never sent to the server.',
    wrongKey: 'This recovery key does not match your vault.',
    invalidVault:
      'The vault received from the server is invalid: your keys were not restored. Notify the server administrator.',
  },
})
