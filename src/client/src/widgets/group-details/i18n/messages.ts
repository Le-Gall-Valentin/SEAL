import { defineMessages } from '@/shared/i18n'

// Maquettes Conv-Ordinateur et Conv-Tablette ; méta sans créateur et singuliers : ADR 0041 (points 4 et 5).
export const groupDetailsMessages = defineMessages({
  fr: {
    title: 'Infos du groupe',
    closePanel: 'Fermer le panneau',
    close: 'Fermer',
    meta: '{count} membres · Créé le {date}',
    metaOne: '1 membre · Créé le {date}',
    rename: 'Renommer le groupe',
    encryption: 'Les messages sont chiffrés pour chaque membre et signés par leur auteur.',
    members: '{count} membres',
    membersOne: '1 membre',
    add: 'Ajouter des membres',
    addHint:
      'Vous pouvez ajouter uniquement vos amis. Les membres ne sont pas forcément amis entre eux.',
    you: 'Vous',
    admin: 'Admin',
    notFriend: 'Pas dans vos amis',
    remove: 'Retirer {name} du groupe',
    leave: 'Quitter le groupe',
    // KEY-52, ADR 0054 (décision 7) : état de la clé d'un membre, en lecture seule.
    keyVerified: 'Clé vérifiée',
    keyUnverified: 'Clé non vérifiée',
    keyChanged: 'Clé modifiée',
  },
  en: {
    title: 'Group info',
    closePanel: 'Close panel',
    close: 'Close',
    meta: '{count} members · Created on {date}',
    metaOne: '1 member · Created on {date}',
    rename: 'Rename the group',
    encryption: 'Messages are encrypted for each member and signed by their author.',
    members: '{count} members',
    membersOne: '1 member',
    add: 'Add members',
    addHint: 'You can only add your friends. Members are not necessarily friends with each other.',
    you: 'You',
    admin: 'Admin',
    notFriend: 'Not in your friends',
    remove: 'Remove {name} from the group',
    leave: 'Leave the group',
    keyVerified: 'Key verified',
    keyUnverified: 'Key not verified',
    keyChanged: 'Key changed',
  },
})
