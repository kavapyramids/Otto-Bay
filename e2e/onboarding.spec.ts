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

test('Reset password (Phase 34) asks first, removes the password and keeps the PIN', async ({ page }) => {
  await newHire(page, PIN)
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'jo@example.com' })
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: "Reset Jo's password" }).click()
  const ask = page.getByRole('dialog', { name: "Reset Jo's password?" })
  await expect(ask.getByText(/Removes Jo's password and signs Jo out\./)).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toBeHidden()
  await row.getByRole('button', { name: 'Manage Jo' }).click()
  await page.getByRole('button', { name: "Reset Jo's password" }).click()
  await page.getByRole('dialog', { name: "Reset Jo's password?" }).getByRole('button', { name: 'Reset password' }).click()
  await expect(page.getByText("Jo's password is removed. They choose a new one with Forgot your password.")).toBeVisible()
  await expect(row.getByText('Not set up')).toBeVisible()

  // History shows RJ the reset straight away.
  await openTab(page, 'Office')
  await openHistory(page)
  await page.locator('details').filter({ has: page.getByRole('heading', { name: 'Sign-in changes, last 7 days' }) }).locator('summary').first().click()
  await expect(page.getByRole('list', { name: 'Sign-in changes' }).getByText("RJ reset Jo's password")).toBeVisible()

  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', OWN)
  await expect(page.getByRole('alert')).toHaveText("That email and password didn't match. Try again.")
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, PIN)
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

const DEMO_CODE = '24681357'
const NEW_PASSWORD = 'pohutukawa-77'

test('Forgot your password? (Phase 34): a wrong code is refused, the right one saves the password, keeps the PIN and signs in', async ({ page }) => {
  await newHire(page, PIN)
  await openSignIn(page)
  await page.getByLabel('Work email').fill('jo@example.com')
  await page.getByRole('button', { name: 'Forgot your password?' }).click()
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText(`Your code is ${DEMO_CODE}.`)

  await page.getByLabel('Code').fill('11112222')
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel('New password again', { exact: true }).fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Save and sign in' }).click()
  await expect(page.getByRole('alert')).toHaveText("That code didn't work. Check it, or ask for a new one.")
  await expect(page.getByLabel('Code')).toHaveValue('')

  await page.getByLabel('Code').fill(DEMO_CODE)
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel('New password again', { exact: true }).fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Save and sign in' }).click()
  await signedInAs(page, 'Jo')
  await expect(page.getByText("Password saved. You've been signed out everywhere else.")).toBeVisible()

  // The old password is gone, the new one and the PIN work.
  await openSignIn(page)
  await passwordSignIn(page, 'jo@example.com', OWN)
  await expect(page.getByRole('alert')).toHaveText("That email and password didn't match. Try again.")
  await passwordSignIn(page, 'jo@example.com', NEW_PASSWORD)
  await signedInAs(page, 'Jo')
  await openSignIn(page)
  await page.getByRole('button', { name: 'Sign in with PIN instead' }).click()
  await pinSignIn(page, PIN)
  await signedInAs(page, 'Jo')
})

test('Your email (Phase 34): the current password, then the code, then the new address shows', async ({ page }) => {
  await newHire(page, null)
  await openProfilePage(page, 'Profile')
  const card = page.locator('#your-email')
  await expect(card.getByText('jo@example.com')).toBeVisible()
  await card.getByRole('button', { name: 'Change email' }).click()
  const sheet = page.getByRole('dialog', { name: 'Change email' })
  await sheet.getByLabel('New work email').fill('jo.new@example.com')
  await sheet.getByLabel('Your password', { exact: true }).fill('not-mine-99')
  await sheet.getByRole('button', { name: 'Send code' }).click()
  await expect(sheet.getByRole('alert')).toBeVisible()
  await sheet.getByLabel('Your password', { exact: true }).fill(OWN)
  await sheet.getByRole('button', { name: 'Send code' }).click()
  await expect(sheet.getByRole('status')).toContainText('jo.new@example.com')
  await sheet.getByLabel('Code').fill(DEMO_CODE)
  await sheet.getByRole('button', { name: 'Confirm' }).click()
  await expect(card.getByText('Email saved. Other devices are signed out.')).toBeVisible()
  await expect(card.getByText('jo.new@example.com')).toBeVisible()
})

// Not a check: `PHASE34_SHOTS=docs/handoffs/screens/phase-34 npx playwright test onboarding -g pictures --project=desktop`
// writes the pictures. Animations are off for each shot: a full-page capture restarts the sheet's slide-in, which
// otherwise catches the Change email sheet mostly off the right edge.
const shots = process.env.PHASE34_SHOTS
for (const scheme of ['light', 'dark'] as const)
  for (const [size, viewport] of [['laptop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const)
    test(`pictures: forgot password and your email, ${scheme} ${size}`, async ({ page }) => {
      test.skip(!shots || (scheme === 'dark' && size === 'phone'))
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize(viewport)
      const snap = (name: string) => page.screenshot({ path: `${shots}/${size}-${scheme}-${name}.png`, fullPage: true, animations: 'disabled' })
      await newHire(page, null)
      await openSignIn(page)
      await snap('signin-links')
      await page.getByLabel('Work email').fill('jo@example.com')
      await page.getByRole('button', { name: 'Forgot your password?' }).click()
      await snap('forgot-1-email')
      await page.getByRole('button', { name: 'Email me a code' }).click()
      await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
      await snap('forgot-2-code')
      await page.getByLabel('Code').fill('11112222')
      await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
      await page.getByLabel('New password again', { exact: true }).fill(NEW_PASSWORD)
      await page.getByRole('button', { name: 'Save and sign in' }).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await snap('forgot-3-wrong-code')
      await page.getByLabel('Code').fill(DEMO_CODE)
      await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
      await page.getByLabel('New password again', { exact: true }).fill(NEW_PASSWORD)
      await page.getByRole('button', { name: 'Save and sign in' }).click()
      await expect(page.getByText("Password saved. You've been signed out everywhere else.")).toBeVisible()
      await snap('forgot-4-saved')

      await openProfilePage(page, 'Profile')
      const card = page.locator('#your-email')
      await card.scrollIntoViewIfNeeded()
      await snap('email-1-card')
      await card.getByRole('button', { name: 'Change email' }).click()
      const sheet = page.getByRole('dialog', { name: 'Change email' })
      await sheet.getByLabel('New work email').fill('jo.new@example.com')
      await sheet.getByLabel('Your password', { exact: true }).fill(NEW_PASSWORD)
      await page.waitForTimeout(400)
      await snap('email-2-sheet')
      await sheet.getByRole('button', { name: 'Send code' }).click()
      await expect(sheet.getByLabel('Code')).toBeVisible()
      await page.waitForTimeout(200)
      await snap('email-3-code')
      await sheet.getByLabel('Code').fill(DEMO_CODE)
      await sheet.getByRole('button', { name: 'Confirm' }).click()
      await expect(card.getByText('Email saved. Other devices are signed out.')).toBeVisible()
      await snap('email-4-done')
    })
