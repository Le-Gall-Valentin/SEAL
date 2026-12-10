import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { PASSWORD_INPUT_MAX_LENGTH } from '@/entities/password'
import { useRetryAfterLock, useSubmitGuard } from '@/shared/lib'
import { reauthFailureOf } from './reauthFailure'
import { useReauthApi } from './reauthApiPort'

/** AUTH-55, ADR 0055 (décision 14) : la preuve saisie, mot de passe ou code de l'application. */
export type ReauthMode = 'password' | 'totp'

/** Borne du code de l'application, comme le champ de la désactivation : le serveur juge le reste. */
const CODE_MAX_LENGTH = 64

/**
 * AUTH-55, ADR 0035, ADR 0055 (décision 14) : ré-authentification par mot de passe ou par le code de l'application.
 * Une réussite prévient l'écran, qui relance l'action ; une preuve refusée vide son champ ; un 429 bloque le formulaire
 * jusqu'à la fin de Retry-After.
 */
export function useReauthentication(onReauthenticated: () => void) {
  const api = useReauthApi()
  const [mode, setMode] = useState<ReauthMode>('password')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const guard = useSubmitGuard()
  const clearFields = () => {
    setPassword('')
    setCode('')
  }
  const mutation = useMutation({
    mutationFn: (proof: { readonly mode: ReauthMode; readonly value: string }) =>
      proof.mode === 'password'
        ? api.reauthenticate(proof.value)
        : api.reauthenticateWithCode(proof.value),
    onSuccess: () => {
      clearFields()
      onReauthenticated()
    },
    onError: (error) => {
      const kind = reauthFailureOf(error).kind
      if (kind === 'invalid-password' || kind === 'invalid-code' || kind === 'rate-limited') {
        clearFields()
      }
    },
  })
  const { error, reset } = mutation
  const locked = useRetryAfterLock(error, reset)
  const value = mode === 'password' ? password : code.trim()
  const ready =
    value !== '' &&
    value.length <= (mode === 'password' ? PASSWORD_INPUT_MAX_LENGTH : CODE_MAX_LENGTH)
  const canSubmit = !locked && !mutation.isPending && ready
  /** Changer de preuve efface la saisie et le refus précédent ; sous un 429, le blocage reste. */
  const switchTo = (next: ReauthMode) => {
    clearFields()
    if (!locked) {
      reset()
    }
    setMode(next)
  }
  return {
    mode,
    password,
    setPassword,
    code,
    setCode,
    codeMaxLength: CODE_MAX_LENGTH,
    failure: error === null ? null : reauthFailureOf(error),
    locked,
    pending: mutation.isPending,
    canSubmit,
    chooseTotp: () => {
      switchTo('totp')
    },
    choosePassword: () => {
      switchTo('password')
    },
    submit: () => {
      if (canSubmit) {
        guard.run(async () => {
          await mutation.mutateAsync({ mode, value })
          // CDC 3 : la mutation, et la preuve qu'elle porte, quittent le cache dès la réussite.
          mutation.reset()
        })
      }
    },
    /**
     * Fermeture du dialogue : rien de la saisie ni du refus ne reste pour la prochaine ouverture, et la mutation quitte
     * le cache ; sous un 429, elle reste jusqu'à la fin de Retry-After, qui tient le blocage. La preuve redevient le
     * mot de passe.
     */
    clear: () => {
      clearFields()
      setMode('password')
      if (!locked) {
        reset()
      }
    },
  }
}
