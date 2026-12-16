import { type Browser, type BrowserContext, expect, test as base } from '@playwright/test'

/**
 * TRN-22, ADR 0057 (décision 2) : chaque page de chaque test de bout en bout écoute `securitypolicyviolation` ; une
 * violation signalée fait échouer le test. Tous les contextes sont surveillés, une seule fois chacun : ceux de
 * `browser.newContext` et le contexte par défaut, même réutilisé (mode UI). Une violation survenue hors d'un test
 * (`beforeAll`, `afterAll`, page partagée entre tests en série) fait échouer le test suivant, ou la fin du worker.
 */
const violations: string[] = []
const watched = new WeakSet<BrowserContext>()
const BINDING = '__sealCspViolation'

async function watch(context: BrowserContext): Promise<void> {
  if (watched.has(context)) {
    return
  }
  watched.add(context)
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

/** Les violations relevées et non encore vérifiées, vidées : pour le test qui prouve que la garde mord. */
export function takeCspViolations(): readonly string[] {
  return violations.splice(0)
}

export const test = base.extend<
  { cspGuard: undefined },
  { browser: Browser; cspWorkerGuard: undefined }
>({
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
  context: async ({ context }, use) => {
    await watch(context)
    await use(context)
  },
  // Après le dernier test et les hooks afterAll du worker : rien ne reste sans vérification.
  cspWorkerGuard: [
    async ({ browser }, use) => {
      await use(undefined)
      expect(
        takeCspViolations(),
        `violations de la CSP hors test (TRN-22) sous ${browser.browserType().name()}`,
      ).toEqual([])
    },
    { scope: 'worker', auto: true },
  ],
  cspGuard: [
    async ({ browser }, use) => {
      const name = browser.browserType().name()
      expect(
        takeCspViolations(),
        `violations de la CSP avant ce test (TRN-22) sous ${name}`,
      ).toEqual([])
      await use(undefined)
      expect(takeCspViolations(), `violations de la CSP (TRN-22) sous ${name}`).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
