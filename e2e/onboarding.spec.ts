import { expect, test, type Page } from '@playwright/test'
import { switchPerson } from './helpers.ts'

/** Phase 24: setup codes in the demo. A manager gives a code, the new person types it on /setup and chooses a PIN. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

/** RJ adds a person and returns the setup code shown (read from the code's own text). */
async function addPerson(page: Page, name: string): Promise<string> {
  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await page.getByLabel('First name').fill(name)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const code = (await page.getByRole('img', { name: /^Setup code/ }).textContent()) ?? ''
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  await page.getByRole('button', { name: 'Done' }).click()
  return code
}

async function setUp(page: Page, code: string, pin: string) {
  await page.goto('/')
  await page.getByRole('link', { name: 'First time here?' }).click()
  await page.getByLabel('Setup code').fill(code)
  await page.getByLabel('New PIN', { exact: true }).fill(pin)
  await page.getByLabel('New PIN again').fill(pin)
  await page.getByRole('button', { name: 'Set my PIN' }).click()
}

test('a manager gets a setup code for a person who is not set up', async ({ page }) => {
  await page.goto('/')
  await addPerson(page, 'Ana')
  const row = page.getByRole('listitem').filter({ hasText: 'Ana' })
  await expect(row.getByText('Not set up')).toBeVisible()
  await row.getByRole('button', { name: 'Give Ana a setup code' }).click()
  await page.getByRole('button', { name: 'Setup code', exact: true }).click()
  await expect(page.getByText('Give Ana this setup code:')).toBeVisible()
  await expect(page.getByText(/lasts 30 minutes/)).toBeVisible()
})

test('a new person sets a PIN with the code, then signs in', async ({ page }) => {
  await page.goto('/')
  const code = await addPerson(page, 'Ana')
  await switchPerson(page)
  // Lower case and no hyphen are fine.
  await setUp(page, code.replace('-', '').toLowerCase(), '48261975')
  await expect(page.getByText('PIN set. Sign in with it now.')).toBeVisible()
  await page.getByRole('button', { name: /^Ana/ }).click()
  await expect(page.getByRole('link', { name: 'Staff' })).toHaveCount(0)
  await expect(page.locator('#account-button')).toContainText('Ana')
})

test('a used code is refused with the same words as a wrong one', async ({ page }) => {
  await page.goto('/')
  const code = await addPerson(page, 'Ana')
  await switchPerson(page)
  await setUp(page, code, '48261975')
  await expect(page.getByText('PIN set. Sign in with it now.')).toBeVisible()
  await setUp(page, code, '59372816')
  await expect(page.getByRole('status').filter({ hasText: "That code didn't work" })).toBeVisible()
  await expect(page).toHaveURL(/\/setup$/)
})

test('the button says Setup code until the person sets up, then Reset PIN', async ({ page }) => {
  await page.goto('/')
  const code = await addPerson(page, 'Ana')
  await page.goto('/staff')
  const row = () => page.getByRole('listitem').filter({ hasText: 'Ana' })
  await expect(row().getByRole('button', { name: 'Give Ana a setup code' })).toHaveText('Setup code')
  await switchPerson(page)
  await setUp(page, code, '48261975')
  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await expect(row().getByRole('button', { name: "Reset Ana's PIN" })).toHaveText('Reset PIN')
  await expect(row().getByText('Not set up')).toHaveCount(0)
  // A reset puts them back to not set up.
  await row().getByRole('button', { name: "Reset Ana's PIN" }).click()
  await page.getByRole('button', { name: 'Reset PIN', exact: true }).click()
  await expect(page.getByRole('img', { name: /^Setup code/ })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(row().getByText('Not set up')).toBeVisible()
})

test('Copy puts the setup code on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await page.getByLabel('First name').fill('Ana')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const code = (await page.getByRole('img', { name: /^Setup code/ }).textContent()) ?? ''
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(page.getByText('Copied')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code)
})

test('Suggest a PIN fills both boxes with a PIN the person can read, and it sets up', async ({ page }) => {
  await page.goto('/')
  const code = await addPerson(page, 'Ana')
  await switchPerson(page)
  await page.getByRole('link', { name: 'First time here?' }).click()
  await page.getByLabel('Setup code').fill(code)
  await page.getByRole('button', { name: 'Suggest a PIN' }).click()
  const said = page.getByText(/^Suggested PIN filled in:/)
  await expect(said).toBeVisible()
  const shown = ((await said.textContent()) ?? '').match(/(\d{4}) (\d{4})/)
  const pin = shown ? shown[1] + shown[2] : ''
  expect(pin).toMatch(/^\d{8}$/)
  await expect(page.getByLabel('New PIN', { exact: true })).toHaveValue(pin)
  await expect(page.getByLabel('New PIN again')).toHaveValue(pin)
  await page.getByRole('button', { name: 'Set my PIN' }).click()
  await expect(page.getByText('PIN set. Sign in with it now.')).toBeVisible()
})
