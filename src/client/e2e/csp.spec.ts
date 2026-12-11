import { expect, takeCspViolations, test } from './support/csp'

test('TRN-22, ADR 0057 (décision 2) : une écriture HTML sans Trusted Types est refusée, et la garde la relève', async ({
  page,
}) => {
  await page.goto('/connexion')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const refused = await page.evaluate(() => {
    try {
      document.createElement('div').innerHTML = '<b>essai</b>'
      return false
    } catch (error) {
      return error instanceof TypeError
    }
  })

  expect(refused).toBe(true)
  await expect.poll(() => takeCspViolations().join(' ')).toContain('require-trusted-types-for')
})
