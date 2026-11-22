import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { expect, test } from '@playwright/test'

// The production site sends the CSP in vercel.json, which allows no inline scripts. This builds the app, serves the build
// with that same header from a small Node server, and checks the page still sets its theme before paint and logs no CSP violation.
const HEADERS = JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers as { key: string; value: string }[]
const CSP = HEADERS.find((h) => h.key === 'Content-Security-Policy')!.value
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }

let out = ''
let server: Server
let origin = ''

test.beforeAll(async () => {
  test.setTimeout(180_000)
  out = mkdtempSync(join(tmpdir(), 'gb-csp-'))
  execSync(`npx vite build --outDir "${out}" --emptyOutDir`, { env: { ...process.env, VITE_DATA_SOURCE: 'demo' }, stdio: 'ignore' })
  server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^([/\\]\.\.)+/, '')
    let file = join(out, path)
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(out, 'index.html')
    for (const h of HEADERS) res.setHeader(h.key, h.value)
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
    res.end(readFileSync(file))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})

test.afterAll(() => server?.close())

for (const scheme of ['dark', 'light'] as const) {
  test(`under the production CSP the ${scheme} device theme is set and nothing is blocked`, async ({ page }) => {
    const blocked: string[] = []
    page.on('console', (m) => m.text().includes('Content Security Policy') && blocked.push(m.text()))
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(origin + '/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
    // A saved choice beats the device.
    await page.evaluate(() => localStorage.setItem('gb-appearance', 'dark'))
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#141413')
    // The service worker and the manifest load under worker-src and manifest-src.
    await page.evaluate(() => navigator.serviceWorker.ready)
    expect(blocked).toEqual([])
  })
}

test('production sends the extra isolation and permission headers', () => {
  expect(CSP).toContain("worker-src 'self'")
  expect(CSP).toContain("manifest-src 'self'")
  expect(HEADERS.find((h) => h.key === 'Cross-Origin-Opener-Policy')?.value).toBe('same-origin')
  expect(HEADERS.find((h) => h.key === 'Permissions-Policy')?.value).toContain('payment=(), usb=()')
})
