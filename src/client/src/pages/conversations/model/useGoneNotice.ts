import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { ROUTES } from '@/shared/config'

/**
 * CNV-06, ADR 0041 (point 4) : l'adresse d'une conversation disparue revient à la liste (sur téléphone, la barre du bas
 * reparaît). Son alerte reste à l'écran, pas dans l'historique, pour ne pas revenir à chaque rechargement ; elle
 * s'efface quand une autre conversation s'ouvre. Rend vrai tant que l'alerte s'affiche.
 */
export function useGoneNotice({
  gone,
  selectedId,
  requested,
}: {
  /** La conversation ouverte a disparu (404, ou directe sans interlocuteur). */
  readonly gone: boolean
  /** La conversation ouverte, celle de l'adresse sauf un groupe tout juste quitté. */
  readonly selectedId: string | null
  /** La conversation de l'adresse. */
  readonly requested: string | null
}): boolean {
  const navigate = useNavigate()
  const [goneId, setGoneId] = useState<string | null>(null)
  if (gone && goneId !== selectedId) {
    setGoneId(selectedId)
  } else if (!gone && requested !== null && goneId !== null) {
    setGoneId(null)
  }
  useEffect(() => {
    if (gone) {
      void navigate(ROUTES.HOME, { replace: true })
    }
  }, [gone, navigate])
  return gone || goneId !== null
}
