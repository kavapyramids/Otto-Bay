import { expect, test, type Page } from '@playwright/test'
import { openHistory, openProfilePage, openTab, switchPerson } from './helpers.ts'

/**
 * Phase 27: work email and password first, PIN second, in the demo. The demo keeps passwords and PINs in memory only,
 * so after the first page.goto('/') every step moves through the app's own links (a page load would forget them).
 */

const PIN = '48261975'
const OWN = 'kowhai-tide-41'

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

/** RJ adds a person with a work email, makes them a temporary password and returns it (read from the dialog). */
async function addWithTempPassword(page: Page, name: string, email: string): Promise<string> {
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('First name').fill(name)
  await page.getByLabel('Work email').first().fill(email)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(`${name} is added. Make them a temporary password on their row below`)).toBeVisible()
  const row = page.getByRole('listitem').filter({ hasText: email })
  await expect(row.getByText('Not set up')).toBeVisible()
  await row.getByRole('button', { name: `Manage ${name}` }).click()
  await page.getByRole('button', { name: `Make a temporary password for ${name}` }).click()
  const dialog = page.getByRole('dialog', { name: `Temporary password for ${name}` })
  await expect(dialog.getByText("It won't be shown again.")).toBeVisible()
  await expect(dialog.getByText(/^It lasts 48 hours, until /)).toBeVisible()
  const temporary = ((await dialog.locator('[translate="no"]').textContent()) ?? '').trim()
  expect(temporary).toMatch(/^[a-z]+[0-9]{4}$/)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()
  return temporary
}

/** Signs out and opens the real sign-in screen from the demo's list of names. */
async function openSignIn(page: Page) {
  await switchPerson(page)
  await page.getByRole('button', { name: 'Sign in with email and password, or a PIN' }).click()
}

async function passwordSignIn(page: Page, email: string, password: string) {
  await page.getByLabel('Work email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

async function pinSignIn(page: Page, pin: string) {
  await page.getByRole('textbox', { name: 'Please enter your staff PIN' }).fill(pin)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

/** The first-time step: the new password twice, then a PIN or Skip the PIN for now. */
async function firstTime(page: Page, password: string, pin: string | null) {
  await expect(page.getByRole('heading', { name: 'Welcome to Ottobay' })).toBeVisible()
  await page.getByLabel('New password', { exact: true }).fill(password)
  await page.getByLabel('New password again', { exact: true }).fill(password)
  if (pin) {
    await page.getByLabel('New PIN', { exact: true }).fill(pin)
    await page.getByLabel('New PIN again', { exact: true }).fill(pin)
  } else {
    await page.getByLabel('Skip the PIN for now').check()
  }
  await page.getByRole('button', { name: 'Save and sign in' }).click()
}

const signedInAs = (page: Page, name: string) => expect(page.locator('#account-button')).toContainText(name)

/** Adds Jo and takes her through the first-time step, leaving her signed in. */
async function newHire(page: Page, pin: string | null) {
  await page.goto('/')
  const temporary = await addWithTempPassword(page, 'Jo', 'jo@example.com')
  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', temporary)
  await firstTime(page, OWN, pin)
  await signedInAs(page, 'Jo')
  return temporary
}

test('the temporary password opens the first-time step; with a PIN, both ways then sign in', async ({ page }) => {
  const temporary = await newHire(page, PIN)
  await expect(page.getByRole('link', { name: 'Staff' })).toHaveCount(0)

  // Email and password.
  await openSignIn(page)
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  await passwordSignIn(page, 'jo@example.com', OWN)
  await signedInAs(page, 'Jo')

  // The temporary password is used up.
  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', temporary)
  await expect(page.getByRole('alert')).toHaveText("That email and password didn't match. Try again.")
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')
})

test('Sign in with PIN instead, and the choice is remembered next time', async ({ page }) => {
  await newHire(page, PIN)
  await openSignIn(page)
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, '11112222')
  await expect(page.getByRole('alert')).toBeVisible()
  await pinSignIn(page, PIN)
  await signedInAs(page, 'Jo')

  await openSignIn(page)
  await expect(page.getByRole('heading', { name: 'Please enter your staff PIN' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign in with email and password instead' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
})

test('the first-time step without a PIN; Set a PIN on Profile later, with the password', async ({ page }) => {
  await newHire(page, null)
  await openProfilePage(page, 'Profile')
  await expect(page.getByRole('heading', { name: 'Set a PIN' })).toBeVisible()
  await page.getByLabel('Your password', { exact: true }).fill(OWN)
  await page.getByLabel('New PIN', { exact: true }).fill(PIN)
  await page.getByLabel('New PIN again', { exact: true }).fill(PIN)
  await page.getByRole('button', { name: 'Set PIN', exact: true }).click()
  await expect(page.getByText('Your PIN is set.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Change PIN' })).toBeVisible()

  await openSignIn(page)
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, PIN)
  await signedInAs(page, 'Jo')
})

test('Change password needs the password now, and the new one signs in', async ({ page }) => {
  await newHire(page, null)
  await openProfilePage(page, 'Profile')
  const form = page.locator('#change-password')
  await form.getByLabel('Your password now', { exact: true }).fill('not-mine-99')
  await form.getByLabel('New password', { exact: true }).fill('pohutukawa-77')
  await form.getByLabel('New password again', { exact: true }).fill('pohutukawa-77')
  await form.getByRole('button', { name: 'Change password' }).click()
  await expect(form.getByText("Your password now didn't match. Try again.")).toBeVisible()
  await form.getByLabel('Your password now', { exact: true }).fill(OWN)
  await form.getByLabel('New password', { exact: true }).fill('pohutukawa-77')
  await form.getByLabel('New password again', { exact: true }).fill('pohutukawa-77')
  await form.getByRole('button', { name: 'Change password' }).click()
  await expect(form.getByText('Your password is changed.')).toBeVisible()

  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', 'pohutukawa-77')
  await signedInAs(page, 'Jo')
})

test('Reset PIN asks first, then the PIN stops working and the password still does', async ({ page }) => {
  await newHire(page, PIN)
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'jo@example.com' })
  await expect(row.getByText('Not set up')).toHaveCount(0)
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: "Reset Jo's PIN" }).click()
  const dialog = page.getByRole('dialog', { name: "Reset Jo's PIN?" })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: "Reset Jo's PIN" }).click()
  await page.getByRole('dialog', { name: "Reset Jo's PIN?" }).getByRole('button', { name: 'Remove PIN' }).click()
  await expect(page.getByText("Jo's PIN is removed.")).toBeVisible()

  await openSignIn(page)
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, PIN)
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Sign in with email and password instead' }).click()
  await passwordSignIn(page, 'jo@example.com', OWN)
  await signedInAs(page, 'Jo')
})

test('Reset password asks first, gives a temporary password, and the old password and PIN both stop working', async ({ page }) => {
  await newHire(page, PIN)
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'jo@example.com' })
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: "Reset Jo's password" }).click()
  const ask = page.getByRole('dialog', { name: "Reset Jo's password?" })
  await expect(ask.getByText(/password and PIN and signs them out everywhere/)).toBeVisible()
  await expect(ask.getByText(/pass on: Jo signs in with it/)).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toBeHidden()
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: "Reset Jo's password" }).click()
  await page.getByRole('dialog', { name: "Reset Jo's password?" }).getByRole('button', { name: 'Reset password' }).click()
  const shown = page.getByRole('dialog', { name: 'Temporary password for Jo' })
  const temporary = ((await shown.locator('[translate="no"]').textContent()) ?? '').trim()
  expect(temporary).toMatch(/^[a-z]+[0-9]{4}$/)
  await shown.getByRole('button', { name: 'Done' }).click()
  await expect(row.getByText('Not set up')).toBeVisible()

  // History shows RJ the reset straight away (the page's data is loaded again after the temporary password).
  await openTab(page, 'Office')
  await openHistory(page)
  await page.locator('details').filter({ has: page.getByRole('heading', { name: 'Sign-in changes, last 7 days' }) }).locator('summary').first().click()
  await expect(page.getByRole('list', { name: 'Sign-in changes' }).getByText("RJ reset Jo's password")).toBeVisible()

  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', OWN)
  await expect(page.getByRole('alert')).toHaveText("That email and password didn't match. Try again.")
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, PIN)
  await expect(page.getByRole('alert')).toBeVisible()

  await page.getByRole('button', { name: 'Sign in with email and password instead' }).click()
  await passwordSignIn(page, 'jo@example.com', temporary)
  await firstTime(page, 'pohutukawa-77', PIN)
  await signedInAs(page, 'Jo')
})

test('Make temporary password over a still-usable one asks first, and Make a new temporary password replaces it', async ({ page }) => {
  await page.goto('/')
  const first = await addWithTempPassword(page, 'Jo', 'jo@example.com')
  const row = page.getByRole('listitem').filter({ hasText: 'jo@example.com' })
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: 'Make a temporary password for Jo' }).click()
  await expect(row.getByText(/^Jo already has a temporary password\. It lasts until /)).toBeVisible()
  await row.getByRole('button', { name: 'Make a new temporary password' }).click()
  const dialog = page.getByRole('dialog', { name: 'Temporary password for Jo' })
  const second = ((await dialog.locator('[translate="no"]').textContent()) ?? '').trim()
  await dialog.getByRole('button', { name: 'Done' }).click()

  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', first)
  await expect(page.getByRole('alert')).toHaveText("That email and password didn't match. Try again.")
  await passwordSignIn(page, 'jo@example.com', second)
  await expect(page.getByRole('heading', { name: 'Welcome to Ottobay' })).toBeVisible()
})

test('Remove my PIN on Profile needs the password, then the PIN stops working and the password still does', async ({ page }) => {
  await newHire(page, PIN)
  await openProfilePage(page, 'Profile')
  await page.getByRole('button', { name: 'Remove my PIN' }).click()
  const form = page.getByRole('form', { name: 'Remove your PIN?' })
  await form.getByLabel('Your password', { exact: true }).fill(OWN)
  await form.getByRole('button', { name: 'Remove PIN' }).click()
  await expect(page.getByText(/^Your PIN is removed\./)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Set a PIN' })).toBeVisible()

  await openSignIn(page)
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, PIN)
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Sign in with email and password instead' }).click()
  await passwordSignIn(page, 'jo@example.com', OWN)
  await signedInAs(page, 'Jo')
})

test("a sample person tries Set a PIN with the demo's password, shown as a demo hint on Profile", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openProfilePage(page, 'Profile')
  const hint = page.getByText(/^Demo: the sample people's password is /)
  await expect(hint).toBeVisible()
  const password = ((await hint.locator('[translate="no"]').textContent()) ?? '').trim()
  await page.getByLabel('Your password', { exact: true }).fill(password)
  await page.getByLabel('New PIN', { exact: true }).fill(PIN)
  await page.getByLabel('New PIN again', { exact: true }).fill(PIN)
  await page.getByRole('button', { name: 'Set PIN', exact: true }).click()
  await expect(page.getByText('Your PIN is set.')).toBeVisible()
})

test('Copy puts the temporary password on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium only')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('First name').fill('Ana')
  await page.getByLabel('Work email').first().fill('ana@example.com')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'Manage Ana' }).click()
  await page.getByRole('button', { name: 'Make a temporary password for Ana' }).click()
  const dialog = page.getByRole('dialog', { name: 'Temporary password for Ana' })
  const temporary = ((await dialog.locator('[translate="no"]').textContent()) ?? '').trim()
  await dialog.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(dialog.getByText('Copied')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(temporary)
})
