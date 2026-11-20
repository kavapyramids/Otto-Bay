import { defineConfig, devices } from '@playwright/test'

// ponytail: Chromium only; add a phone profile when the dashboards land (Phase 2).
export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:5180' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Own port, never reused, so e2e always tests this checkout and not another session's dev server on 5173.
  webServer: {
    command: 'npm run dev -- --port 5180 --strictPort',
    url: 'http://localhost:5180',
    reuseExistingServer: false,
  },
})
