import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The major.minor of package.json's version ("0.2"), shown on Profile > About.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(version.split('.').slice(0, 2).join('.')) },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'supabase/functions/**/*.test.ts'],
    // Tests read like the yard clock: local times in the fixtures mean Christchurch time on any machine or CI.
    env: { TZ: 'Pacific/Auckland' },
  },
})
