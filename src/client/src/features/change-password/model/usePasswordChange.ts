import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  canSubmitPassword,
  confirmMismatch,
  evaluatePassword,
  PASSWORD_INPUT_MAX_LENGTH,
  passwordStrength,
  rulesAfterRefusal,
  stillCompromised,
  usePasswordBlocklist,
} from '@/entities/password'
import { LOGIN_METHODS_QUERY_KEY } from '@/entities/account'
import type { Account } from '@/entities/session'
import { isFormFailure, useRetryAfterLock, useSubmitGuard } from '@/shared/lib'
import { passwordChangeFailureOf } from './passwordChangeFailure'
import { usePasswordChangeApi } from './passwordChangeApiPort'
import type { PasswordChange } from '../api/IPasswordChangeApi'

/**
 * ACC-01 : mot de passe actuel, nouveau mot de passe (règles d'AUTH-11 pour ce compte) et « Déconnecter mes autres
 * sessions », cochée par défaut. Un mot de passe actuel refusé vide son champ ; un nouveau refusé par le serveur
 * marque la liste de blocage ; un 429 bloque le formulaire jusqu'à la fin de Retry-After.
 */
export function usePasswordChange(
  account: Account,
  onChanged: () => void,
  /** ACC-04, ADR 0055 : un compte sans mot de passe en définit un ; un refus faute de mode sudo est rejoué. */
  define: { readonly onReauthRequired: (retry: () => void) => void } | null = null,
) {
  const api = usePasswordChangeApi()
  const client = useQueryClient()
  const blocklist = usePasswordBlocklist()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [confirmTouched, setConfirmTouched] = useState(false)
  const [signOut, setSignOut] = useState(true)
  const [refusedNext, setRefusedNext] = useState<string | null>(null)
  // AUTH-12 : le nouveau mot de passe refusé comme divulgué ; le même ne repart pas.
  const [compromisedNext, setCompromisedNext] = useState<string | null>(null)
  const guard = useSubmitGuard()
  /** Envoi, premier ou rejoué après la ré-authentification : la réussite vide le cache des mutations. */
  const send = (change: PasswordChange) =>
    guard.run(async () => {
      await mutation.mutateAsync(change)
      // CDC 3 : la mutation, et les mots de passe qu'elle porte, quittent le cache dès la réussite.
      mutation.reset()
    })
  const mutation = useMutation({
    mutationFn: (change: PasswordChange) => api.changePassword(change),
    onSuccess: () => {
      setCurrent('')
      setNext('')
      setConfirm('')
      setConfirmTouched(false)
      setSignOut(true)
      setRefusedNext(null)
      if (define !== null) {
        // La carte passe au changement, et la ré-authentification propose désormais le mot de passe.
        void client.invalidateQueries({ queryKey: LOGIN_METHODS_QUERY_KEY })
      }
      onChanged()
    },
    onError: (error, change) => {
      const failure = passwordChangeFailureOf(error)
      if (failure.kind === 'invalid-current' || failure.kind === 'rate-limited') {
        setCurrent('')
      } else if (failure.kind === 'weak') {
        setRefusedNext(change.newPassword)
      } else if (failure.kind === 'compromised') {
        setCompromisedNext(change.newPassword)
      } else if (failure.kind === 'reauth-required' && define !== null) {
        define.onReauthRequired(() => {
          send(change)
        })
      }
    },
  })
  const { error, reset } = mutation
  const locked = useRetryAfterLock(error, reset)
  const evaluated = evaluatePassword(
    next,
    { username: account.username, email: account.email },
    blocklist,
  )
  const rules = rulesAfterRefusal(evaluated, refusedNext, next)
  const failure = error === null ? null : passwordChangeFailureOf(error)
  const compromised = stillCompromised(compromisedNext, next)
  const ready =
    !compromised &&
    (define !== null || current !== '') &&
    current.length <= PASSWORD_INPUT_MAX_LENGTH &&
    canSubmitPassword(rules) &&
    confirm === next
  return {
    current,
    setCurrent,
    next,
    setNext,
    confirm,
    setConfirm,
    touchConfirm: () => {
      setConfirmTouched(true)
    },
    confirmMismatch: confirmMismatch({ password: next, confirm, confirmTouched }),
    compromised,
    signOut,
    setSignOut,
    rules,
    strength: passwordStrength(next, rules),
    currentRefused: failure?.kind === 'invalid-current',
    formFailure: failure !== null && isFormFailure(failure) ? failure : null,
    locked,
    pending: mutation.isPending,
    canSubmit: !locked && !mutation.isPending && ready,
    submit: () => {
      if (!locked && !mutation.isPending && ready) {
        send({
          currentPassword: define === null ? current : null,
          newPassword: next,
          signOutOtherSessions: signOut,
        })
      }
    },
    /**
     * Fermeture du dialogue : aucun mot de passe ne reste pour la prochaine ouverture, et la mutation quitte le cache ;
     * sous un 429, elle reste jusqu'à la fin de Retry-After, qui tient le blocage.
     */
    clear: () => {
      setCurrent('')
      setNext('')
      setConfirm('')
      setConfirmTouched(false)
      setSignOut(true)
      setRefusedNext(null)
      if (!locked) {
        reset()
      }
    },
  }
}
