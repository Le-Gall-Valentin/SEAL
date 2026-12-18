import { defineMessages } from '@/shared/i18n'

// Composant Empreinte de la maquette (KEY-52) ; dialogue « Faire scanner votre clé » de Confiance-Cles (KEY-53).
export const keyMessages = defineMessages({
  fr: {
    fingerprint: 'Motif de la clé {fingerprint}',
    qrTitle: 'Faire scanner votre clé',
    qrText:
      'Votre contact scanne ce QR depuis votre conversation, dans « Sécurité de la conversation ». Il ne porte que le numéro de votre compte et l’empreinte de votre clé : rien de secret.',
    qrLabel: 'QR de l’empreinte de votre clé',
    qrBlocks: 'Empreinte de votre clé, en blocs de quatre caractères',
    close: 'Fermer',
  },
  en: {
    fingerprint: 'Key pattern {fingerprint}',
    qrTitle: 'Have your key scanned',
    qrText:
      'Your contact scans this QR from your conversation, in “Conversation security”. It only holds your account number and your key fingerprint: nothing secret.',
    qrLabel: 'QR code of your key fingerprint',
    qrBlocks: 'Your key fingerprint, in blocks of four characters',
    close: 'Close',
  },
})
