import { defineMessages } from '@/shared/i18n'

// Dialogue-Cle-Recuperation, mot pour mot ; états absents de la maquette : ADR 0029, points 5 et 7. Pas de « Copier »
// (ADR 0029, point 1). Texte sous la clé confirmée au futur, avec Paramètres depuis KEY-35 (ADR 0029, point 9).
export const keySetupMessages = defineMessages({
  fr: {
    step: 'Étape {current} sur 2',
    showTitle: 'Votre clé de récupération',
    showText:
      'Elle seule permet de restaurer vos clés sur un nouvel appareil. SEAL ne la connaît pas et ne pourra jamais la retrouver pour vous.',
    groupsLabel: 'Clé de récupération, 8 groupes de 4 caractères',
    download: 'Télécharger (.txt)',
    onceTitle: 'Affichée une seule fois.',
    onceText:
      'Rangez-la hors de cet appareil : sur papier ou dans un gestionnaire de mots de passe.',
    noted: 'J’ai noté ma clé',
    verifyTitle: 'Vérifiez votre clé',
    verifyText:
      'Saisissez deux groupes tirés au hasard pour confirmer que votre clé est bien notée.',
    group: 'Groupe {number}',
    wrongGroup: 'Ce groupe ne correspond pas à votre clé.',
    confirmed: 'Clé confirmée.',
    savedText: 'Votre trousseau sera sauvegardé chiffré sur le serveur, qui ne pourra pas le lire.',
    // KEY-35, ADR 0029 (point 9) : la phrase sur Paramètres revient avec la régénération (ADR 0054).
    regenerateLater:
      'Vous pourrez régénérer cette clé dans Paramètres › Sécurité ; l’ancienne cessera alors de fonctionner.',
    // KEY-35, ADR 0054 (décision 11) : variante de régénération.
    otherDevices: 'Vos autres appareils vous demanderont la nouvelle clé.',
    review: 'Revoir la clé',
    // KEY-35, ADR 0054 (décision 18) : variante de régénération, texte validé par Valentin, absent de la maquette.
    cancel: 'Annuler',
    // KEY-35, ADR 0054 (décision 21) : attente d'un autre onglet, texte validé par Valentin, absent de la maquette.
    waitingOther: 'Vos clés sont en cours de modification dans un autre onglet.',
    finish: 'Terminer',
    saveFailed: 'Vos clés n’ont pas pu être sauvegardées. Vérifiez votre réseau puis réessayez.',
    fileTitle: 'SEAL — clé de récupération',
    fileAccount: 'Compte : {username}',
  },
  en: {
    step: 'Step {current} of 2',
    showTitle: 'Your recovery key',
    showText:
      'Only it can restore your keys on a new device. SEAL does not know it and can never recover it for you.',
    groupsLabel: 'Recovery key, 8 groups of 4 characters',
    download: 'Download (.txt)',
    onceTitle: 'Shown only once.',
    onceText: 'Store it away from this device: on paper or in a password manager.',
    noted: 'I have written down my key',
    verifyTitle: 'Check your key',
    verifyText:
      'Enter two randomly chosen groups to confirm that your key is written down correctly.',
    group: 'Group {number}',
    wrongGroup: 'This group does not match your key.',
    confirmed: 'Key confirmed.',
    savedText: 'Your keyring will be saved encrypted on the server, which cannot read it.',
    regenerateLater:
      'You can regenerate this key in Settings › Security; the old one will then stop working.',
    otherDevices: 'Your other devices will ask you for the new key.',
    review: 'Review the key',
    cancel: 'Cancel',
    waitingOther: 'Your keys are being changed in another tab.',
    finish: 'Finish',
    saveFailed: 'Your keys could not be saved. Check your network and try again.',
    fileTitle: 'SEAL — recovery key',
    fileAccount: 'Account: {username}',
  },
})
