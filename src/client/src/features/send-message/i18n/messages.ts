import { defineMessages } from '@/shared/i18n'

// Maquettes Conv-Ordinateur et Conv-Telephone-Fil ; refus d'envoi absents de la maquette : ADR 0048, décision 2.
export const sendMessageMessages = defineMessages({
  fr: {
    send: 'Envoyer',
    encrypted: 'Chiffré de bout en bout',
    keyboardHint: 'Entrée pour envoyer · Maj+Entrée pour aller à la ligne',
    // ACC-05, ADR 0056 : aide du mode Ctrl+Entrée, à ajouter à la maquette.
    keyboardHintCtrl: 'Ctrl+Entrée pour envoyer · Entrée pour aller à la ligne',
    tooLong: '4 000 caractères au plus.',
    keyUnavailable: 'Clé indisponible : un membre n’a pas de clé utilisable pour l’instant.',
    keyChangeUnaccepted: 'La clé de {name} a changé : acceptez-la avant d’écrire.',
    notFriends:
      'Vous n’êtes plus amis : vous ne pouvez plus écrire ici. L’historique reste lisible.',
    rateLimited: 'Trop de messages. Réessayez dans {seconds} s.',
    network: 'Envoi impossible : la connexion est coupée. Votre message est gardé ici.',
    refused: 'Envoi refusé. Réessayez.',
    // MSG-10, maquette Etats-Securite « En attente d’envoi ».
    queued: 'En attente',
  },
  en: {
    send: 'Send',
    encrypted: 'End-to-end encrypted',
    keyboardHint: 'Enter to send · Shift+Enter for a new line',
    keyboardHintCtrl: 'Ctrl+Enter to send · Enter for a new line',
    tooLong: '4,000 characters at most.',
    keyUnavailable: 'Key unavailable: a member has no usable key for now.',
    keyChangeUnaccepted: '{name}’s key has changed: accept it before writing.',
    notFriends:
      'You are no longer friends: you can no longer write here. The history stays readable.',
    rateLimited: 'Too many messages. Try again in {seconds} s.',
    network: 'Unable to send: the connection is down. Your message is kept here.',
    refused: 'Sending refused. Try again.',
    queued: 'Pending',
  },
})
