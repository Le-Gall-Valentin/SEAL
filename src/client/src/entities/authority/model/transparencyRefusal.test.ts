import { describe, expect, it } from 'vitest'
import { ApiError, NetworkError } from '@/shared/lib'
import { isServerRefusal } from './transparencyRefusal'

describe('KEY-15, ADR 0059 (décision 10) : un refus du serveur bloque, une panne non', () => {
  it.each<[string, unknown]>([
    [
      'un 400 sur une preuve demandée pour une taille signée',
      new ApiError(400, 'VALIDATION_FAILED'),
    ],
    ['un 404 sur la preuve de cohérence', new ApiError(404, 'NOT_FOUND')],
    ['un 403 sans second facteur en attente', new ApiError(403, 'FORBIDDEN')],
    ['une réponse hors du schéma', new ApiError(200, 'INTERNAL_ERROR')],
  ])('KEY-15 : %s est un refus', (_name, error) => {
    expect(isServerRefusal(error)).toBe(true)
  })

  it.each<[string, unknown]>([
    ['le réseau injoignable', new NetworkError()],
    ['un 500', new ApiError(500, 'INTERNAL_ERROR')],
    ['un 503', new ApiError(503, 'INTERNAL_ERROR')],
    ['un 429', new ApiError(429, 'RATE_LIMITED')],
    [
      'une session expirée (401), que la garde de session traite',
      new ApiError(401, 'UNAUTHENTICATED'),
    ],
    [
      'un second facteur attendu (403), que la garde de session traite',
      new ApiError(403, 'MFA_REQUIRED'),
    ],
    ['une annulation', new DOMException('annulé', 'AbortError')],
    ['une erreur locale', new TypeError('trousseau')],
  ])('A10 : %s n’est pas un refus', (_name, error) => {
    expect(isServerRefusal(error)).toBe(false)
  })
})
