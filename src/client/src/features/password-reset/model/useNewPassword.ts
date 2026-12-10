import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  canSubmitPassword,
  confirmMismatch,
  evaluatePassword,
  passwordStrength,
  rulesAfterRefusal,
  usePasswordBlocklist,
  stillCompromised,
} from '@/entities/password'
import { ROUTES } from '@/shared/config'
import { isFormFailure, useClock, useRetryAfterLock, useSubmitGuard } from '@/shared/lib'
import { linkState, minutesLeft, resetFailureOf } from './resetLink'
import { usePasswordResetApi } from './passwordResetApiPort'

/** État de navigation de la connexion après une réinitialisation réussie (ADR 0024, point 9). */
export interface PasswordResetDone {
  readonly passwordReset: true
}

/**
 * AUTH-70, ADR 0022 : lecture du lien, puis choix du nouveau mot de passe, avec les règles d'AUTH-11 pour le compte du
 * lien. Une réussite mène à la connexion, sans session ouverte ; un lien mort affiche « Ce lien n'est plus valable. ».
 */
export function useNewPassword(token: string | null, linkId: number) {
  const api = usePasswordResetApi()
  const clock = useClock()
  const navigate = useNavigate()
  const blocklist = usePasswordBlocklist()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [confirmTouched, setConfirmTouched] = useState(false)
  const [refusedPassword, setRefusedPassword] = useState<string | null>(null)
  // AUTH-12 : le mot de passe refusé comme divulgué ; le même ne repart pas.
  const [compromisedPassword, setCompromisedPassword] = useState<string | null>(null)
  const [linkDead, setLinkDead] = useState(false)
  const guard = useSubmitGuard()

  // Le jeton n'entre pas dans la clé : il ne vit que dans la fermeture ; linkId distingue un second lien.
  const link = useQuery({
    queryKey: ['password-reset', 'inspect', linkId],
    queryFn: async () => {
      if (token === null) {
        throw new Error('jeton absent')
      }
      const link = await api.inspect(token)
      // « Ce lien expire dans N minutes », compté à la lecture du lien.
      return { ...link, minutesLeft: minutesLeft(link.expiresAt, clock.now()) }
    },
    enabled: token !== null,
    staleTime: Infinity,
    gcTime: 0,
  })
  const mutation = useMutation({
    mutationFn: (newPassword: string) =>
      token === null ? Promise.reject(new Error('jeton absent')) : api.confirm(token, newPassword),
    onSuccess: () => {
      const state: PasswordResetDone = { passwordReset: true }
      void navigate(ROUTES.LOGIN, { replace: true, state })
    },
    onError: (error, submitted) => {
      const failure = resetFailureOf(error)
      if (failure.kind === 'expired-link') {
        setLinkDead(true)
      } else if (failure.kind === 'password') {
        setRefusedPassword(submitted)
      } else if (failure.kind === 'compromised') {
        setCompromisedPassword(submitted)
      }
    },
  })
  const locked = useRetryAfterLock(mutation.error, mutation.reset)

  const account = link.data
  const evaluated = evaluatePassword(
    password,
    { username: account?.username ?? '', email: account?.email ?? '' },
    blocklist,
  )
  const rules = rulesAfterRefusal(evaluated, refusedPassword, password)
  const failure = mutation.error === null ? null : resetFailureOf(mutation.error)
  const mismatch = confirmMismatch({ password, confirm, confirmTouched })
  const compromised = stillCompromised(compromisedPassword, password)
  const canSubmit =
    account !== undefined &&
    !compromised &&
    canSubmitPassword(rules) &&
    confirm === password &&
    !locked &&
    !mutation.isPending

  return {
    state: linkState({
      hasToken: token !== null,
      linkDead,
      failure: link.isError ? resetFailureOf(link.error) : null,
      loaded: account !== undefined,
    }),
    linkFailure: link.isError ? resetFailureOf(link.error) : null,
    retryLink: () => {
      void link.refetch()
    },
    account,
    password,
    setPassword,
    confirm,
    setConfirm,
    touchConfirm: () => {
      setConfirmTouched(true)
    },
    rules,
    strength: passwordStrength(password, rules),
    confirmMismatch: mismatch,
    compromised,
    alert: failure !== null && isFormFailure(failure) ? failure : null,
    canSubmit,
    submit: () => {
      if (canSubmit) {
        guard.run(() => mutation.mutateAsync(password))
      }
    },
  }
}
