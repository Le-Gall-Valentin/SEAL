import { defineMessages } from '@/shared/i18n'

// KEY-33, 16.1 : textes d'Etats-Cles (carte « autre clé d'identité servie ») ; une réinitialisation attestée a le sien
// (ADR 0061, décisions 6 et 11).
export const identityChangedPageMessages = defineMessages({
  fr: {
    title: 'Identité SEAL modifiée',
    text: 'Le serveur présente pour votre compte une autre clé d’identité que celle de cet appareil. Par sécurité, SEAL est bloqué : prévenez l’administrateur du serveur.',
    textReset:
      'Le serveur présente pour votre compte une autre clé d’identité que celle de cet appareil. Si vous avez réinitialisé votre identité depuis un autre appareil, effacez les clés de cet appareil. Sinon, par sécurité, prévenez l’administrateur du serveur.',
  },
  en: {
    title: 'SEAL identity changed',
    text: 'The server presents another identity key for your account than the one on this device. For your safety, SEAL is blocked: notify the server administrator.',
    textReset:
      'The server presents another identity key for your account than the one on this device. If you reset your identity from another device, erase this device’s keys. Otherwise, for your safety, notify the server administrator.',
  },
})
