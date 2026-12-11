import { expect, takeCspViolations, test } from './support/csp'

test('TRN-22, ADR 0057 (décision 2) : la garde relève une écriture HTML sans Trusted Types', async ({
  page,
}) => {
  await page.goto('/connexion')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await page.evaluate(() => {
    document.createElement('div').innerHTML = '<b>essai</b>'
  })

  await expect.poll(() => takeCspViolations().join(' ')).toContain('require-trusted-types-for')
})
