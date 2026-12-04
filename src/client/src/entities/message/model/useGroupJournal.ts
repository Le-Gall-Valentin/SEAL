import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useRevocationListIssuedAt } from '@/entities/authority/@x/message'
import { useContactRegistry, useContactsVersion } from '@/entities/contact/@x/message'
import type { Member } from '@/entities/conversation/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import type { ServedGroupOp } from '@/shared/crypto'
import { useMountedActivityGate } from '@/shared/lib'
import { GroupChainError, type GroupChainFault, type GroupState, replayGroup } from './groupChain'
import { type GroupStanding, groupOpsKey, groupVerdictKey, readGroupOps } from './groupOpsCache'
import { type GroupOpTrust, trustedGroupOp } from './groupTrust'
import { matchesServerView } from './groupView'
import { useMessagesApi } from './messagesPort'
import { useOpeningSources } from './useOpeningSources'

/** La vue d'un groupe que le serveur rend (CDC 14.5), à confronter au journal signé. */
export interface GroupView {
  readonly id: string
  readonly name: string | null
  readonly members: readonly Member[]
}

/**
 * GRP-12, GRP-13, ADR 0051 (décisions 8 et 9) : ce que le journal signé établit d'un groupe.
 * - `pending` : lecture ou vérification en cours, ou en attente d'une action (AUTH-52) ;
 * - `verified` : la chaîne entière se vérifie et la vue du serveur la redonne ;
 * - `key_changed` : un acteur a signé par une clé autre que celle du registre (KEY-51), à accepter ;
 * - `compromised` : signature, forme, chaînage, droit ou liste du serveur différente.
 */
export type GroupVerdict =
  | { readonly state: 'pending' }
  | {
      readonly state: 'verified'
      readonly group: GroupState
      /** L'état après chaque opération : `history[s - 1]` vaut à `groupSeq` s (7.7 étape 8). */
      readonly history: readonly GroupState[]
    }
  | { readonly state: 'key_changed'; readonly userId: string }
  | {
      readonly state: 'compromised'
      readonly reason: GroupChainFault | 'signature' | 'server_list'
    }

const PENDING: GroupVerdict = { state: 'pending' }

/** A10 : vérifications reprises au plus trois fois de suite, comme les accusés. */
const MAX_RETRIES = 3

/** Tous les champs d'une opération, en une chaîne : la clé de son verdict. */
function opKey(op: ServedGroupOp): string {
  return JSON.stringify([
    op.conversationId,
    op.seq,
    op.actorId,
    op.type,
    op.prevHash,
    op.actorCertSerial,
    op.targets,
    op.name,
    op.at,
    op.signature,
  ])
}

/** La vue en une chaîne stable : membres, rôles et nom. */
function signatureOf(view: GroupView): string {
  const members = view.members
    .map((member) => `${member.userId.toLowerCase()}:${member.role}`)
    .sort()
    .join(',')
  return `${members}|${view.name ?? ''}`
}

function sameVerdict(left: GroupVerdict, right: GroupVerdict): boolean {
  if (left.state !== right.state) {
    return false
  }
  if (left.state === 'verified' && right.state === 'verified') {
    return left.group.opHash === right.group.opHash
  }
  return JSON.stringify(left) === JSON.stringify(right)
}

/**
 * GRP-12, GRP-13 (ADR 0051, décision 9) : le journal d'un groupe, lu en entier depuis CREATE après une action
 * (AUTH-52), complété par `group.op`, puis vérifié opération par opération (certificat, signature, registre des
 * contacts) et rejoué. La vue du serveur doit redonner l'état obtenu ; un écart fait relire la vue et le journal, et
 * s'il demeure, le groupe est « intégrité compromise ». `view` vaut `null` pour une conversation directe.
 */
export function useGroupJournal(
  view: GroupView | null,
  me: string,
  refreshView: () => Promise<unknown>,
): GroupVerdict {
  const api = useMessagesApi()
  const store = useKeyStore()
  const client = useQueryClient()
  const gate = useMountedActivityGate()
  const contacts = useContactRegistry(me)
  const version = useContactsVersion(me)
  const crl = useRevocationListIssuedAt()
  const sources = useOpeningSources(gate)
  const id = view?.id ?? ''
  const ops = useQuery({
    queryKey: groupOpsKey(id),
    queryFn: ({ signal }) => readGroupOps(client, api, id, signal),
    // AUTH-52 : jamais lu de lui-même ; l'effet ci-dessous le lit après une action.
    enabled: false,
    staleTime: Number.POSITIVE_INFINITY,
  })
  const data = ops.data
  const stale = ops.isStale
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (view === null || (data !== undefined && !stale)) {
      return
    }
    gate.run(`group-ops:${id}`, () => {
      void client
        .query({
          queryKey: groupOpsKey(id),
          queryFn: ({ signal }) => readGroupOps(client, api, id, signal),
          staleTime: 0,
        })
        .catch(() => undefined)
    })
  }, [view, id, data, stale, gate, client, api, attempt])

  const [verdict, setVerdict] = useState<GroupVerdict>(PENDING)
  const trusts = useRef(new Map<string, GroupOpTrust>())
  const rechecked = useRef(new Set<string>())
  // La garde ne garde qu'une tâche par clé : seul l'écart de la dernière relecture planifiée est « en cours ».
  const rechecking = useRef<string | null>(null)
  const retries = useRef(0)

  useEffect(() => {
    if (view === null || data === undefined) {
      return
    }
    const run = { cancelled: false }
    const deps = { me, store, contacts, ...sources }
    // ADR 0052 (décision 5) : les membres que le journal établit quand il se rejoue, pour le panneau du groupe.
    let members: readonly string[] | null = null

    const judge = async (chain: readonly ServedGroupOp[]): Promise<GroupVerdict> => {
      for (const op of chain) {
        // KEY-51 : une acceptation de clé change la version du registre, et chaque opération se rejuge ; une nouvelle
        // CRL aussi (KEY-14, ADR 0052 décision 6). GRP-13 : la clé couvre tous les champs : une opération resservie
        // modifiée sous la même signature est revérifiée.
        const key = `${String(version)}:${String(crl)}:${opKey(op)}`
        let trust = trusts.current.get(key)
        if (trust === undefined) {
          trust = await trustedGroupOp(deps, op)
          trusts.current.set(key, trust)
        }
        if (trust === 'untrusted') {
          return { state: 'compromised', reason: 'signature' }
        }
        if (trust === 'key_changed') {
          return { state: 'key_changed', userId: op.actorId.toLowerCase() }
        }
      }
      let history: readonly GroupState[]
      try {
        history = await replayGroup(chain, id)
      } catch (error) {
        if (error instanceof GroupChainError) {
          return { state: 'compromised', reason: error.fault }
        }
        throw error
      }
      const group = history.at(-1)
      members = group === undefined ? null : [...group.arrivals.keys()]
      if (group !== undefined && matchesServerView(group, view)) {
        return { state: 'verified', group, history }
      }
      // GRP-13 : un écart peut venir d'une vue ou d'un journal en retard d'une opération ; il n'est retenu qu'après
      // avoir relu l'une et l'autre (sous la garde d'activité, AUTH-52). ADR 0052 (décision 6) : l'écart ne compte pour
      // relu qu'une fois la relecture terminée ; une vérification annulée n'en lance aucune. Une relecture remplacée
      // par une autre (même clé de la garde) ne bloque rien : son écart, revu, se replanifie.
      const mismatch = `${group?.opHash ?? ''}|${signatureOf(view)}`
      if (rechecked.current.has(mismatch)) {
        return { state: 'compromised', reason: 'server_list' }
      }
      if (run.cancelled || rechecking.current === mismatch) {
        return PENDING
      }
      rechecking.current = mismatch
      gate.run(`group-recheck:${id}`, () => {
        void Promise.allSettled([
          refreshView(),
          client.query({
            queryKey: groupOpsKey(id),
            queryFn: ({ signal }) => readGroupOps(client, api, id, signal),
            staleTime: 0,
          }),
        ]).then(() => {
          if (rechecking.current === mismatch) {
            rechecking.current = null
          }
          rechecked.current.add(mismatch)
          setAttempt((value) => value + 1)
        })
      })
      return PENDING
    }

    void (async () => {
      let next: GroupVerdict
      let waiting = false
      try {
        next = await judge(data)
      } catch {
        // AUTH-52, A10 : certificat ou CRL qui attend une action, ou panne : en attente, rejugé après l'action.
        next = PENDING
        waiting = true
      }
      if (run.cancelled) {
        return
      }
      setVerdict((current) => (sameVerdict(current, next) ? current : next))
      // GRP-13, ADR 0051 (décision 11), ADR 0052 (décision 5) : le verdict et les membres du journal, pour l'aperçu de
      // la liste et le panneau du groupe (sans relire le journal, AUTH-52). Des membres seulement d'un journal qui se
      // rejoue : vérifié, ou contredit par la liste du serveur.
      const standing: GroupStanding = {
        state: next.state,
        members:
          next.state === 'verified' ||
          (next.state === 'compromised' && next.reason === 'server_list')
            ? members
            : null,
      }
      client.setQueryData(groupVerdictKey(id), standing)
      if (!waiting) {
        retries.current = 0
      } else if (retries.current < MAX_RETRIES) {
        retries.current += 1
        gate.run(`group-verify:${id}`, () => {
          setAttempt((value) => value + 1)
        })
      }
    })()
    return () => {
      run.cancelled = true
    }
  }, [
    view,
    id,
    data,
    version,
    crl,
    me,
    store,
    contacts,
    sources,
    gate,
    client,
    api,
    refreshView,
    attempt,
  ])

  // Sans groupe ni journal lu, rien n'est établi : le dernier verdict d'un autre état ne vaut plus.
  return view === null || data === undefined ? PENDING : verdict
}
