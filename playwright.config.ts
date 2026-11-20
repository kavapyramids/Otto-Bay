import { defineConfig, devices } from '@playwright/test'

// Every spec runs twice: on a desktop and at phone width (375px, Chromium so CI needs one browser only).
export default defineConfig({
  testDir: 'e2e',
  // Christchurch time, like the real phones and laptops, so Done today and reports match on any CI machine.
  use: { baseURL: 'http://localhost:5180', timezoneId: 'Pacific/Auckland' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } } },
  ],
  // Own port, never reused, so e2e always tests this checkout and not another session's dev server on 5173.
  webServer: {
    // The demo store, so e2e never touches the live Supabase project (and runs in CI without its keys).
    command: 'npm run dev -- --port 5180 --strictPort',
    env: { VITE_DATA_SOURCE: 'demo' },
    url: 'http://localhost:5180',
    reuseExistingServer: false,
  },
})
