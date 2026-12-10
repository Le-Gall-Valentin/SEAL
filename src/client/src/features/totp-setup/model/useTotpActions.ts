import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { refreshSession } from '@/entities/session'
import { EMPTY_CODE, isCodeComplete, useRetryAfterLock, useSubmitGuard } from '@/shared/lib'
import { totpFailureOf } from './totpFailure'
import { useTotpSetupApi } from './totpSetupApiPort'

/** AUTH-55 : l'action refusée faute de mode sudo, rejouée après la ré-authentification. */
export type ReauthRequired = (retry: () => void) => void

/**
 * AUTH-40, AUTH-44 : activation en deux étapes. Le secret en attente est demandé à l'ouverture ; le code de
 * l'application l'active, puis les 10 codes de secours s'affichent une fois. Secret et codes ne vivent que dans cet
 * état : le dialogue démonté, ils disparaissent.
 */
export function useTotpEnable(onReauthRequired: ReauthRequired, onCodeCleared: () => void) {
  const api = useTotpSetupApi()
  const client = useQueryClient()
  const [cells, setCells] = useState<readonly string[]>(EMPTY_CODE)
  const guard = useSubmitGuard()
  const setup = useMutation({
    mutationFn: () => api.setup(),
    onError: (error) => {
      if (totpFailureOf(error).kind === 'reauth-required') {
        onReauthRequired(() => {
          setup.mutate()
        })
      }
    },
  })
  const enable = useMutation({
    mutationFn: (code: string) => api.enable(code),
    onSuccess: () => refreshSession(client),
    onError: (error) => {
      const kind = totpFailureOf(error).kind
      if (kind === 'invalid-code' || kind === 'qr-expired') {
        setCells(EMPTY_CODE)
        onCodeCleared()
      }
      // ADR 0055 (décision 14) : le secret en attente a expiré ; un nouveau est demandé, à scanner.
      if (kind === 'qr-expired') {
        setup.mutate()
      }
    },
  })
  // Le secret est demandé une fois, à l'ouverture du dialogue (StrictMode monte deux fois en développement).
  const started = useRef(false)
  useEffect(() => {
    if (!started.current) {
      started.current = true
      setup.mutate()
    }
  }, [setup])
  const locked = useRetryAfterLock(enable.error, enable.reset)
  const canEnable =
    setup.data !== undefined && isCodeComplete(cells) && !locked && !enable.isPending
  const setupFailure = setup.error === null ? null : totpFailureOf(setup.error)
  return {
    enrollment: setup.data,
    setupFailure: setupFailure?.kind === 'reauth-required' ? null : setupFailure,
    cells,
    setCells,
    locked,
    canEnable,
    pending: enable.isPending,
    failure: enable.error === null ? null : totpFailureOf(enable.error),
    recoveryCodes: enable.data,
    enable: () => {
      if (canEnable) {
        guard.run(() => enable.mutateAsync(cells.join('')))
      }
    },
  }
}

/** AUTH-44 : désactivation en mode sudo, par un code de l'application ou un code de secours. */
export function useTotpDisable(onReauthRequired: ReauthRequired, onDisabled: () => void) {
  const api = useTotpSetupApi()
  const client = useQueryClient()
  const [code, setCode] = useState('')
  const guard = useSubmitGuard()
  const disable = useMutation({
    mutationFn: (value: string) => api.disable(value),
    onSuccess: async () => {
      await refreshSession(client)
      onDisabled()
    },
    onError: (error, value) => {
      if (totpFailureOf(error).kind === 'reauth-required') {
        onReauthRequired(() => {
          disable.mutate(value)
        })
      }
    },
  })
  const locked = useRetryAfterLock(disable.error, disable.reset)
  const trimmed = code.trim()
  const canDisable = trimmed.length > 0 && !locked && !disable.isPending
  const failure = disable.error === null ? null : totpFailureOf(disable.error)
  return {
    code,
    setCode,
    locked,
    canDisable,
    pending: disable.isPending,
    failure: failure?.kind === 'reauth-required' ? null : failure,
    disable: () => {
      if (canDisable) {
        guard.run(() => disable.mutateAsync(trimmed))
      }
    },
  }
}

/** AUTH-43 : régénération confirmée, en mode sudo ; les nouveaux codes s'affichent une fois. */
export function useRecoveryCodesRenewal(onReauthRequired: ReauthRequired) {
  const api = useTotpSetupApi()
  const client = useQueryClient()
  const guard = useSubmitGuard()
  const renew = useMutation({
    mutationFn: () => api.regenerateRecoveryCodes(),
    // ADR 0055 (décision 14) : /me est relu, la pastille repasse à dix codes.
    onSuccess: () => refreshSession(client),
    onError: (error) => {
      if (totpFailureOf(error).kind === 'reauth-required') {
        onReauthRequired(() => {
          renew.mutate()
        })
      }
    },
  })
  const failure = renew.error === null ? null : totpFailureOf(renew.error)
  return {
    pending: renew.isPending,
    failure: failure?.kind === 'reauth-required' ? null : failure,
    recoveryCodes: renew.data,
    renew: () => {
      guard.run(() => renew.mutateAsync())
    },
  }
}
