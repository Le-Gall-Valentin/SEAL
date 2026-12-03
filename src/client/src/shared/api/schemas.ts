import { z } from 'zod'

/** Base64url sans remplissage d'exactement `bytes` octets ; shared/crypto en vérifie ensuite la forme canonique. */
export const base64url = (bytes: number) =>
  z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${String(Math.ceil((bytes * 4) / 3))}}$`))

/** RFC 9562, forme canonique écrite par le serveur : 8-4-4-4-12 en minuscules. */
export const lowercaseUuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)

/**
 * ISO 8601 en UTC, à la milliseconde au plus, converti en millisecondes Unix : les structures signées portent des
 * millisecondes, et une précision plus fine ne se retrouverait pas dans la signature. Java omet une fraction nulle
 * (`…:00Z`) : de zéro à trois décimales passent.
 */
export const isoMillis = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/)
  .transform((text) => Date.parse(text))
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
