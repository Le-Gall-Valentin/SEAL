import { defineConfig, devices } from '@playwright/test'

const ci = Boolean(process.env['CI'])
// QA-06, ADR 0057 (décision 6) : la démonstration (@demo) se lance seule, après `docker compose restart app`, par
// `npm run e2e:demo` ; la suite par défaut l'écarte (limite d'inscription de SEC-10).
const demo = process.env['SEAL_DEMO'] === '1'

// Bout en bout contre SEAL lancé par docker compose (https://localhost:8443). Le certificat mkcert
// est reconnu par Chromium une fois l'autorité locale installée (scripts/gen-certs.sh).
export default defineConfig({
  testDir: './e2e',
  forbidOnly: ci,
  ...(demo ? { grep: /@demo/u } : { grepInvert: /@demo/u }),
  retries: ci ? 1 : 0,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['SEAL_BASE_URL'] ?? 'https://localhost:8443',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
