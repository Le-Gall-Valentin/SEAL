import { defineMessages } from '@/shared/i18n'

// Maquettes Conv-Ordinateur et Conv-Telephone-Fil ; refus d'envoi absents de la maquette : ADR 0048, décision 2.
export const sendMessageMessages = defineMessages({
  fr: {
    send: 'Envoyer',
    encrypted: 'Chiffré de bout en bout',
    keyboardHint: 'Entrée pour envoyer · Maj+Entrée pour aller à la ligne',
    tooLong: '4 000 caractères au plus.',
    keyUnavailable: 'Clé indisponible : un membre n’a pas de clé utilisable pour l’instant.',
    keyChangeUnaccepted: 'La clé de {name} a changé : acceptez-la avant d’écrire.',
    notFriends:
      'Vous n’êtes plus amis : vous ne pouvez plus écrire ici. L’historique reste lisible.',
    rateLimited: 'Trop de messages. Réessayez dans {seconds} s.',
    network: 'Envoi impossible : la connexion est coupée. Votre message est gardé ici.',
    refused: 'Envoi refusé. Réessayez.',
  },
})
