import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { refreshSession } from '@/entities/session'
import {
  EMPTY_CODE,
  type FormFailure,
  failureOf,
  isCodeComplete,
  useRetryAfterLock,
  useSubmitGuard,
} from '@/shared/lib'
import { formatRecoveryCode, isRecoveryCode } from './recoveryCode'
import { useTotpLoginApi } from './totpLoginApiPort'

/** Refus du second facteur : code faux ou pas déjà accepté (INVALID_CODE), ou échec commun d'un formulaire. */
export type TotpLoginFailure = { readonly kind: 'invalid-code' } | FormFailure

export function totpLoginFailureOf(error: unknown): TotpLoginFailure {
  const failure = failureOf(error)
  if (failure.kind !== 'refused') {
    return failure
  }
  return failure.code === 'INVALID_CODE' ? { kind: 'invalid-code' } : { kind: 'unexpected' }
}

/**
 * AUTH-24, AUTH-43 : le code de l'application (six cases) ou un code de secours. Un succès relit /me : la session est
 * complète, et la garde mène à l'accueil. Un code faux vide la saisie ; un 429 la bloque jusqu'à Retry-After (SEC-10).
 * Le mode (secours ou non) est tenu par l'écran, dont la consigne en dépend (ADR 0055, décision 14).
 */
export function useTotpLogin(
  recovery: boolean,
  onRecoveryChange: (recovery: boolean) => void,
  onCodeCleared: (recovery: boolean) => void,
) {
  const api = useTotpLoginApi()
  const client = useQueryClient()
  const [cells, setCells] = useState<readonly string[]>(EMPTY_CODE)
  const [recoveryCode, setRecoveryCode] = useState('')
  const guard = useSubmitGuard()
  const verify = useMutation({
    mutationFn: (code: string) => api.verify(code),
    onSuccess: () => refreshSession(client),
    onError: (error) => {
      if (totpLoginFailureOf(error).kind === 'invalid-code') {
        setCells(EMPTY_CODE)
        setRecoveryCode('')
        onCodeCleared(recovery)
      }
    },
  })
  const locked = useRetryAfterLock(verify.error, verify.reset)
  const code = recovery ? recoveryCode : cells.join('')
  const complete = recovery ? isRecoveryCode(recoveryCode) : isCodeComplete(cells)
  const canVerify = complete && !locked && !verify.isPending
  return {
    recovery,
    cells,
    setCells,
    recoveryCode,
    setRecoveryCode: (raw: string) => {
      setRecoveryCode(formatRecoveryCode(raw))
    },
    chooseRecovery: () => {
      verify.reset()
      onRecoveryChange(true)
    },
    chooseApp: () => {
      verify.reset()
      setRecoveryCode('')
      onRecoveryChange(false)
    },
    locked,
    canVerify,
    failure: verify.error === null ? null : totpLoginFailureOf(verify.error),
    verify: () => {
      if (canVerify) {
        guard.run(() => verify.mutateAsync(code))
      }
    },
  }
}
