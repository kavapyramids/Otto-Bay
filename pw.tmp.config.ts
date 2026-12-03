import { defineConfig, devices } from '@playwright/test'

// Every spec runs twice: on a desktop and at phone width (375px, Chromium so CI needs one browser only).
export default defineConfig({
  testDir: 'e2e',
  // Christchurch time, like the real phones and laptops, so Done today and reports match on any CI machine.
  use: {
    baseURL: 'http://localhost:5180',
    timezoneId: 'Pacific/Auckland',
    trace: 'retain-on-failure',
    // The first-time tour is off for every spec but e2e/tour.spec.ts, which clears this switch.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:5180', localStorage: [{ name: 'gb-tour-off', value: '1' }] }] },
  },
  // Two workers on a laptop (the default is half the cores, which starves each test when other work is running); CI picks its own.
  workers: process.env.CI ? undefined : 2,
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } } },
  ],
  // Own port, never reused, so e2e always tests this checkout and not another session's dev server on 5173.
  webServer: {
    // A built bundle served by `vite preview`, not the on-demand dev server: every test used to pay for Vite compiling modules
    // on first request, which is what timed out under load. VITE_DATA_SOURCE=demo keeps e2e off the live Supabase project (and
    // runs in CI without its keys). VITE_DEMO_ADMIN=yes lets `?admin` work in this build (the app ignores it in a normal
    // production build); only this test build sets it. Output goes to dist-e2e so it never touches dist/.
    command: 'npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port 5180 --strictPort',
    env: { VITE_DATA_SOURCE: 'demo', VITE_DEMO_ADMIN: 'yes' },
    url: 'http://localhost:5180',
    reuseExistingServer: false,
    // The build runs first, so allow for it (this is the server start-up limit, not a test timeout).
    timeout: 180_000,
  },
})
