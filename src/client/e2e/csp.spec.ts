import { expect, takeCspViolations, test } from './support/csp'

test('TRN-22, ADR 0057 (décisions 2 et 10) : une écriture HTML sans Trusted Types est refusée, et la garde en relève exactement une violation', async ({
  page,
}) => {
  await page.goto('/connexion')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // Le chargement de l'application ne lève rien : seule l'écriture ci-dessous doit apparaître.
  expect(takeCspViolations()).toEqual([])

  const refused = await page.evaluate(() => {
    try {
      document.createElement('div').innerHTML = '<b>essai</b>'
      return false
    } catch (error) {
      return error instanceof TypeError
    }
  })

  expect(refused).toBe(true)
  await expect
    .poll(() => takeCspViolations())
    .toEqual([expect.stringMatching(/^require-trusted-types-for trusted-types-sink /u)])
})

test('TRN-22, ADR 0057 (décision 10) : aucune politique Trusted Types ne peut être créée, pas même default', async ({
  page,
}) => {
  await page.goto('/connexion')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const created = await page.evaluate(() => {
    const factory: unknown = Reflect.get(window, 'trustedTypes')
    if (typeof factory !== 'object' || factory === null) {
      return 'absent'
    }
    const createPolicy: unknown = Reflect.get(factory, 'createPolicy')
    if (typeof createPolicy !== 'function') {
      return 'absent'
    }
    try {
      Reflect.apply(createPolicy, factory, ['default', { createHTML: (value: string) => value }])
      return 'créée'
    } catch {
      return 'refusée'
    }
  })

  expect(created).toBe('refusée')
  await expect.poll(() => takeCspViolations()).toEqual([expect.stringMatching(/^trusted-types /u)])
})
