import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 34: teams on the Staff page. Mia, the demo's used-car manager, comes with ?mia (like ?admin). */
async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

test('a department manager sees only their own department, adds into it, and cannot turn anyone off', async ({ page }) => {
  await page.goto('/?mia')
  await signInAs(page, 'Mia')
  await openTab(page, 'Staff')
  await expect(page.getByRole('heading', { name: 'Your department: Used cars' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Manage Rosie' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Manage Jean' })).toBeVisible()
  for (const other of ['Martin', 'Kiz', 'Eyad', 'Tracy']) await expect(page.getByText(other, { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Manage Mia' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Manage Rosie' }).click()
  await expect(page.getByRole('button', { name: "Reset Rosie's PIN" })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Turn off|Hide) Rosie/ })).toHaveCount(0)
})

test('a department manager adds a groomer into their own department, with no department to pick', async ({ page }) => {
  await page.goto('/?mia')
  await signInAs(page, 'Mia')
  await openTab(page, 'Staff')
  await page.getByRole('button', { name: 'Add a person' }).click()
  const form = page.getByRole('dialog', { name: 'Add a person' })
  await expect(form.getByLabel('Department')).toHaveCount(0)
  await expect(form.getByText('They join your department: Used cars.')).toBeVisible()
  await form.getByLabel('Role').selectOption('groomer')
  await form.getByLabel('First name').fill('Zed')
  await form.getByLabel('Work email').fill('zed@example.com')
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Manage Zed' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your department: Used cars' })).toBeVisible()
})

test('the manager sees everyone under department headings', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await openTab(page, 'Staff')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Used cars', 'New cars', 'Service', 'No department yet', 'Managers'])
})

// Not a check: `PHASE34_SHOTS=docs/handoffs/screens/phase-34 npx playwright test teams` writes the Staff page pictures.
const shots = process.env.PHASE34_SHOTS
for (const scheme of ['light', 'dark'] as const)
  for (const [size, viewport] of [['laptop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const)
    test(`pictures: ${scheme} ${size}`, async ({ page }) => {
      test.skip(!shots)
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize(viewport)
      for (const [who, file, url] of [['Tracy', 'staff-manager', '/?mia'], ['Mia', 'staff-team-manager', '/?mia']] as const) {
        await page.goto(url)
        await signInAs(page, who)
        await openTab(page, 'Staff')
        await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeVisible()
        await page.screenshot({ path: `${shots}/${size}-${scheme}-${file}.png`, fullPage: true })
        await page.getByRole('button', { name: who === 'Tracy' ? 'Manage Rosie' : 'Manage Rosie' }).click()
        await page.waitForTimeout(300)
        await page.screenshot({ path: `${shots}/${size}-${scheme}-${file}-manage.png` })
        await page.keyboard.press('Escape')
      }
    })
