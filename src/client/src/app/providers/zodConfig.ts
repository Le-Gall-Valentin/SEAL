import { z } from 'zod'

/**
 * CDC 12.3, TRN-20 et TRN-22 (ADR 0057, décision 2) : Zod 4 sonde `new Function` pour compiler ses schémas ; sous la
 * CSP (`script-src` sans `unsafe-eval`) et Trusted Types, la sonde échoue mais signale une violation. Sans compilation,
 * rien n'est sondé. Importé en tête de l'API publique de la couche app, avant le premier schéma construit.
 */
z.config({ jitless: true })
