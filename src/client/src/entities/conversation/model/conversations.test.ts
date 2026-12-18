import { describe, expect, it } from 'vitest'
import type { Conversation, Member } from '../api/IConversationsApi'
import {
  canAdd,
  canLeave,
  sendsReadState,
  canRemove,
  canRename,
  counterpartOf,
  counterpartDeleted,
  hasNoCounterpart,
  hasTitle,
  isAdmin,
  formerMemberLabel,
  formerMemberUsername,
  isDeletedAccount,
  isGroupNameValid,
  matchConversation,
  memberFirstName,
  memberOf,
  otherFirstNames,
  senderFirstName,
  seatsLeft,
  sortConversations,
  titleOf,
} from './conversations'

const ME = 'me'
const member = (userId: string, displayName: string, role: Member['role'] = 'MEMBER'): Member => ({
  userId,
  username: `${userId}.u`,
  displayName,
  role,
  deleted: false,
})

function conversation(overrides: Partial<Conversation>): Conversation {
  return {
    id: 'c1',
    type: 'GROUP',
    name: 'Ski du dimanche',
    members: [member(ME, 'Moi', 'ADMIN'), member('camille', 'Camille Tremblay')],
    createdAt: new Date('2026-11-20T10:00:00Z'),
    lastServerSeq: 0,
    lastSenderSeq: null,
    memberships: [],
    lastEnvelope: null,
    unreadCount: 0,
    left: false,
    ...overrides,
  }
}

const direct = conversation({
  type: 'DIRECT',
  name: null,
  members: [member(ME, 'Moi'), member('mathis', 'Mathis Bouchard')],
})

describe('entities/conversation : règles de la liste et des groupes (CNV-04, CNV-10, GRP-03)', () => {
  it('CNV-04 : une directe se nomme par son interlocuteur ; sans lui, elle n’a pas de titre', () => {
    expect(counterpartOf(direct, ME)?.userId).toBe('mathis')
    expect(titleOf(direct, ME, 'Compte supprimé')).toBe('Mathis Bouchard')
    expect(titleOf(conversation({}), ME, 'Compte supprimé')).toBe('Ski du dimanche')
    const alone = conversation({ type: 'DIRECT', name: null, members: [member(ME, 'Moi')] })
    expect(counterpartOf(alone, ME)).toBeUndefined()
    expect(titleOf(alone, ME, 'Compte supprimé')).toBeUndefined()
  })

  it('ACC-07 : la directe d’un compte supprimé prend le titre donné, ni son prénom ni la recherche ne le trouvent', () => {
    const gone: Member = {
      userId: 'mathis',
      username: '',
      displayName: '',
      role: 'MEMBER',
      deleted: true,
    }
    const orphan = conversation({ type: 'DIRECT', name: null, members: [member(ME, 'Moi'), gone] })

    expect(titleOf(orphan, ME, 'Compte supprimé')).toBe('Compte supprimé')
    expect(memberFirstName(orphan, 'mathis')).toBeUndefined()
    expect(matchConversation(orphan, ME, 'a')).toBe(false)
  })

  it('WCAG 4.1.2, CNV-04 : une conversation a un titre, sauf une directe sans interlocuteur ou un groupe sans nom', () => {
    expect(hasTitle(direct, ME)).toBe(true)
    expect(hasTitle(conversation({}), ME)).toBe(true)
    expect(hasTitle(conversation({ name: null }), ME)).toBe(false)
    expect(
      hasTitle(conversation({ type: 'DIRECT', name: null, members: [member(ME, 'Moi')] }), ME),
    ).toBe(false)
    const gone: Member = {
      userId: 'mathis',
      username: '',
      displayName: '',
      role: 'MEMBER',
      deleted: true,
    }
    // ACC-07 : la directe d'un compte supprimé s'intitule « Compte supprimé ».
    expect(
      hasTitle(
        conversation({ type: 'DIRECT', name: null, members: [member(ME, 'Moi'), gone] }),
        ME,
      ),
    ).toBe(true)
  })

  it('CNV-04, ADR 0048 : par activité, le dernier message d’abord ; sans message, la date de création ; puis par identifiant', () => {
    const envelope = (iso: string) => ({
      serverSeq: 1,
      serverReceivedAt: Date.parse(iso),
      envelope: {},
    })
    const quiet = conversation({ id: 'a', createdAt: new Date('2026-11-25T00:00:00Z') })
    const busy = conversation({
      id: 'b',
      createdAt: new Date('2026-11-01T00:00:00Z'),
      lastEnvelope: envelope('2026-11-29T12:00:00Z'),
    })
    const older = conversation({
      id: 'c',
      createdAt: new Date('2026-11-01T00:00:00Z'),
      lastEnvelope: envelope('2026-11-20T12:00:00Z'),
    })
    const tie = conversation({ id: 'd', createdAt: new Date('2026-11-25T00:00:00Z') })

    expect(sortConversations([older, quiet, busy, tie]).map((c) => c.id)).toEqual([
      'b',
      'd',
      'a',
      'c',
    ])
  })

  it('CNV-05 : un membre actif se retrouve par son identifiant, quelle que soit la casse ; un ancien membre, non', () => {
    const group = conversation({
      members: [member(ME, 'Moi'), member('Camille', 'Camille Tremblay')],
    })

    expect(memberOf(group, 'camille')?.displayName).toBe('Camille Tremblay')
    expect(memberOf(group, 'parti')).toBeUndefined()
  })

  it('CNV-10 : la recherche porte sur le nom du groupe ou sur l’interlocuteur d’une directe, sans accents', () => {
    expect(matchConversation(conversation({}), ME, 'dimanche')).toBe(true)
    expect(matchConversation(direct, ME, 'bouch')).toBe(true)
    expect(matchConversation(direct, ME, '@mathis')).toBe(true)
    expect(matchConversation(direct, ME, 'moi')).toBe(false)
    expect(matchConversation(conversation({ name: 'Équipe' }), ME, 'equipe')).toBe(true)
    expect(matchConversation(conversation({}), ME, '  ')).toBe(true)
  })

  it('GRP-03 : seul l’administrateur renomme et retire, jamais lui-même ; tout membre ajoute et part', () => {
    const group = conversation({})
    const asMember = conversation({
      members: [member(ME, 'Moi'), member('camille', 'Camille Tremblay', 'ADMIN')],
    })

    expect(isAdmin(group, ME)).toBe(true)
    expect(canRename(group, ME)).toBe(true)
    expect(canRemove(group, ME, 'camille')).toBe(true)
    expect(canRemove(group, ME, ME)).toBe(false)
    expect(canRename(asMember, ME)).toBe(false)
    expect(canRemove(asMember, ME, 'camille')).toBe(false)
    expect(canAdd(asMember)).toBe(true)
    expect(canLeave(asMember)).toBe(true)
  })

  it('GRP-03, ADR 0039 (point 3) : une directe ne se gère pas', () => {
    expect(canRename(direct, ME)).toBe(false)
    expect(canRemove(direct, ME, 'mathis')).toBe(false)
    expect(canAdd(direct)).toBe(false)
    expect(canLeave(direct)).toBe(false)
  })

  it('CNV-07, ADR 0056 (décision 9) : un groupe quitté se relit seulement ; il ne se gère plus, même par son ancien administrateur', () => {
    const left = conversation({ left: true })
    expect(isAdmin(left, ME)).toBe(true)
    expect(canRename(left, ME)).toBe(false)
    expect(canRemove(left, ME, 'camille')).toBe(false)
    expect(canAdd(left)).toBe(false)
    expect(canLeave(left)).toBe(false)
  })

  it('CNV-07, ADR 0056 (décisions 9 et 24) : ni pointeur ni accusé dans un groupe quitté ; partout ailleurs, oui', () => {
    expect(sendsReadState(conversation({ left: true }))).toBe(false)
    expect(sendsReadState(conversation({}))).toBe(true)
  })

  it('GRP-01 : 50 membres au plus ; un groupe plein n’accepte plus d’ajout', () => {
    const full = conversation({
      members: Array.from({ length: 50 }, (_, i) => member(String(i), 'X')),
    })

    expect(seatsLeft(conversation({}))).toBe(48)
    expect(seatsLeft(full)).toBe(0)
    expect(canAdd(full)).toBe(false)
  })
})

describe('entities/conversation : nom d’un groupe (GRP-01, ADR 0040)', () => {
  it('GRP-01, ADR 0040 : 1 à 64 caractères après NFC, sans caractère invisible', () => {
    expect(isGroupNameValid('Ski du dimanche')).toBe(true)
    expect(isGroupNameValid('é'.repeat(64))).toBe(true)
    expect(isGroupNameValid('e\u0301'.repeat(64))).toBe(true)
    expect(isGroupNameValid('é'.repeat(65))).toBe(false)
    expect(isGroupNameValid('   ')).toBe(false)
    expect(isGroupNameValid(`S${String.fromCodePoint(0x200b)}ki`)).toBe(false)
  })
})

describe('entities/conversation : sous-titre d’un groupe (CNV-04, maquette Conv-Ordinateur)', () => {
  it('CNV-04 : les prénoms des autres membres, dans l’ordre d’arrivée, sans l’appelant', () => {
    const group = conversation({
      members: [
        member('camille', 'Camille Tremblay'),
        member(ME, 'Moi'),
        member('ines', 'Inès  Côté'),
      ],
    })

    expect(otherFirstNames(group, ME)).toEqual(['Camille', 'Inès'])
  })

  it('CNV-04, ACC-03 : un premier mot qui ne s’affiche pas (remplissage, marques seules) laisse le nom entier', () => {
    const group = conversation({
      members: [
        member(ME, 'Moi'),
        member('filler', '\u3164 Camille'),
        member('marks', '\u0301\u0302 Mathis'),
        member('single', 'Inès'),
      ],
    })

    expect(otherFirstNames(group, ME)).toEqual(['\u3164 Camille', '\u0301\u0302 Mathis', 'Inès'])
  })
})

describe('entities/conversation : compte supprimé (ACC-07, ADR 0055 décision 14)', () => {
  const gone: Member = {
    userId: 'lea',
    username: '',
    displayName: '',
    role: 'MEMBER',
    deleted: true,
  }

  it('ACC-07, ADR 0061 (décision 8) : la directe d’un compte supprimé garde son interlocuteur, en lecture seule', () => {
    const orphan = conversation({ type: 'DIRECT', name: null, members: [member(ME, 'Moi'), gone] })
    expect(hasNoCounterpart(direct, ME)).toBe(false)
    expect(hasNoCounterpart(orphan, ME)).toBe(false)
    expect(counterpartDeleted(orphan, ME)).toBe(true)
    expect(counterpartDeleted(direct, ME)).toBe(false)
    expect(
      hasNoCounterpart(
        conversation({ type: 'DIRECT', name: null, members: [member(ME, 'Moi')] }),
        ME,
      ),
    ).toBe(true)
    expect(hasNoCounterpart(conversation({}), ME)).toBe(false)
  })

  it('ACC-07 : un ancien membre supprimé est reconnu par sa période ; son message est signé « Compte supprimé »', () => {
    const group = conversation({
      memberships: [
        { userId: ME, joinedSeq: 0, leftSeq: null, deleted: false },
        { userId: 'camille', joinedSeq: 0, leftSeq: null, deleted: false },
        { userId: 'LEA', joinedSeq: 0, leftSeq: 3, deleted: true },
        { userId: 'paul', joinedSeq: 0, leftSeq: 2, deleted: false },
      ],
    })
    expect(isDeletedAccount(group, 'lea')).toBe(true)
    expect(isDeletedAccount(group, 'paul')).toBe(false)
    expect(isDeletedAccount(group, 'camille')).toBe(false)
    expect(senderFirstName(group, 'lea', 'Compte supprimé')).toBe('Compte supprimé')
    expect(senderFirstName(group, 'camille', 'Compte supprimé')).toBe('Camille')
    expect(senderFirstName(group, 'paul', 'Compte supprimé')).toBeUndefined()
  })

  it('ADR 0061 (décision 3), ACC-07 : un ancien membre se nomme « @identifiant » vérifié, jamais un compte supprimé', () => {
    const group = conversation({
      memberships: [
        { userId: 'LEA', joinedSeq: 0, leftSeq: 3, deleted: true },
        { userId: 'paul', joinedSeq: 0, leftSeq: 2, deleted: false },
      ],
    })
    expect(formerMemberLabel(group, 'paul', 'paul.martin')).toBe('@paul.martin')
    expect(formerMemberLabel(group, 'lea', 'lea.durand')).toBeUndefined()
    expect(formerMemberLabel(group, 'paul', undefined)).toBeUndefined()
    expect(formerMemberLabel(group, null, 'paul.martin')).toBeUndefined()
    expect(formerMemberUsername(group, 'paul', 'paul.martin')).toBe('paul.martin')
    expect(formerMemberUsername(group, 'lea', 'lea.durand')).toBeUndefined()
  })
})
