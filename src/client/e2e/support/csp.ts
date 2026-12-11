import { type Browser, type BrowserContext, expect, test as base } from '@playwright/test'

/**
 * TRN-22, ADR 0057 (décision 2) : chaque page de chaque test de bout en bout écoute `securitypolicyviolation` ; une
 * violation signalée, même par la CSP en mode rapport (Trusted Types), fait échouer le test. Les contextes ouverts par
 * `browser.newContext` sont surveillés, le contexte par défaut compris (Playwright l'ouvre par la même méthode).
 */
const violations: string[] = []
const BINDING = '__sealCspViolation'

async function watch(context: BrowserContext): Promise<void> {
  await context.exposeBinding(BINDING, (_source, violation: string) => {
    violations.push(violation)
  })
  await context.addInitScript((binding) => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report: unknown = Reflect.get(window, binding)
      if (typeof report === 'function') {
        const text = `${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${String(event.lineNumber)}`
        void Promise.resolve(Reflect.apply(report, window, [text]))
      }
    })
  }, BINDING)
}

/** Les violations relevées depuis le début du test, vidées : pour le test qui prouve que la garde mord. */
export function takeCspViolations(): readonly string[] {
  return violations.splice(0)
}

export const test = base.extend<{ cspGuard: undefined }, { browser: Browser }>({
  browser: [
    async ({ browser }, use) => {
      const open = browser.newContext.bind(browser)
      browser.newContext = async (options) => {
        const context = await open(options)
        await watch(context)
        return context
      }
      await use(browser)
    },
    { scope: 'worker' },
  ],
  cspGuard: [
    // Dépend du navigateur enveloppé : les contextes ouverts par les tests sont surveillés dès le premier test.
    async ({ browser }, use) => {
      violations.length = 0
      await use(undefined)
      expect(
        takeCspViolations(),
        `violations de la CSP (TRN-22) sous ${browser.browserType().name()}`,
      ).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
