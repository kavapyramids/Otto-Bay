import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { expect, test } from '@playwright/test'

// The production site sends the CSP in vercel.json, which allows no inline scripts. This builds the app, serves the build
// with that same header from a small Node server, and checks the page still sets its theme before paint and logs no CSP violation.
const CONFIG = JSON.parse(readFileSync('vercel.json', 'utf8')).headers as { source: string; headers: { key: string; value: string }[] }[]
const HEADERS = CONFIG.find((c) => c.source === '/(.*)')!.headers
const CSP = HEADERS.find((h) => h.key === 'Content-Security-Policy')!.value
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }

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
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
    // A saved choice beats the device.
    await page.evaluate(() => localStorage.setItem('gb-appearance', 'dark'))
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111d24')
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

test('fonts come from the site itself: no Google host in the policy, no request to one, and every weight loads from /fonts/', async ({ page }) => {
  expect(CSP).not.toMatch(/google|gstatic/i)
  expect(CSP).toContain("font-src 'self';")
  const hosts = new Set<string>()
  const fontFiles = new Set<string>()
  page.on('request', (r) => {
    hosts.add(new URL(r.url()).host)
    if (new URL(r.url()).pathname.startsWith('/fonts/')) fontFiles.add(new URL(r.url()).pathname)
  })
  await page.goto(origin + '/')
  await page.evaluate(() => document.fonts.ready)
  // The sign-in screen uses Outfit (heading), Inter (text) and JetBrains Mono (the PIN box).
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(() => Promise.all(['600 20px Outfit', '700 20px Outfit', '400 16px Inter', '600 16px Inter', '500 16px "JetBrains Mono"', '600 16px "JetBrains Mono"'].map((f) => document.fonts.load(f))))
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replaceAll('"', '')} ${f.weight}`).sort())
  expect(loaded).toEqual(['Inter 400', 'Inter 600', 'JetBrains Mono 500', 'JetBrains Mono 600', 'Outfit 600', 'Outfit 700'])
  expect([...fontFiles].sort()).toEqual(['/fonts/Inter-latin.woff2', '/fonts/JetBrainsMono-latin.woff2', '/fonts/Outfit-latin.woff2'])
  expect([...hosts].filter((h) => /google|gstatic/i.test(h))).toEqual([])
  expect([...hosts]).toEqual([new URL(origin).host])
})
