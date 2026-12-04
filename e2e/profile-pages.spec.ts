import { expect, test, type Page } from '@playwright/test'
import { openAccountMenu, openProfilePage, switchPerson } from './helpers.ts'

/** The Profile area: Profile, Settings, Feedback and About (a left-hand nav on a laptop, a list of pages on a phone), the name menu, and every old address. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(page.locator('#account-button')).toBeVisible()
}

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test('the four pages, each with its own content and no sideways scroll', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openProfilePage(page, 'Profile')
  await expect(page.getByRole('heading', { name: 'You', level: 2 })).toBeVisible()
  expect(await noSideways(page)).toBe(true)

  await openProfilePage(page, 'Settings')
  await expect(page).toHaveURL(/\/profile\/settings$/)
  for (const name of ['Phone notifications', 'Email notifications', 'Appearance', 'Tutorial']) await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible()
  expect(await noSideways(page)).toBe(true)

  await openProfilePage(page, 'Feedback')
  await expect(page).toHaveURL(/\/profile\/feedback$/)
  await expect(page.getByRole('heading', { name: 'Send feedback', level: 2 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'My feedback', level: 2 })).toBeVisible()
  expect(await noSideways(page)).toBe(true)

  await openProfilePage(page, 'About')
  await expect(page).toHaveURL(/\/profile\/about$/)
  await expect(page.getByText(/^Version \d+\.\d+$/)).toBeVisible()
  await expect(page.getByText('Made by KP Enterprise')).toBeVisible()
  await expect(page.getByText('Need help? Ask Tracy or RJ.')).toBeVisible()
  expect(await noSideways(page)).toBe(true)
})

test('on a laptop the nav marks the current page and keeps Sign out apart; on a phone /profile is a list with a back link on each page', async ({ page, isMobile }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openProfilePage(page, 'Settings')
  const nav = page.getByRole('navigation', { name: 'Profile' })
  if (isMobile) {
    await expect(nav).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    await page.getByRole('link', { name: 'Profile', exact: true }).click()
    await expect(page).toHaveURL(/\/profile$/)
    const rows = nav.getByRole('link')
    await expect(rows).toHaveCount(4)
    for (let i = 0; i < 4; i++) expect((await rows.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(64)
    await expect(page.getByRole('button', { name: 'Switch person' }).last()).toBeVisible()
  } else {
    await expect(nav.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('link')).toHaveCount(4)
    await expect(nav.getByRole('button')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Switch person' }).last()).toBeVisible()
  }
})

test('the name menu has Profile, Settings and Sign out, and no Send feedback', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openAccountMenu(page)
  const menu = page.locator('#account-menu')
  await expect(menu.getByRole('button', { name: 'On shift' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Profile' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Settings' })).toBeVisible()
  await expect(menu.getByRole('separator')).toBeVisible()
  await expect(menu.getByRole('button', { name: 'Switch person' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Send feedback' })).toHaveCount(0)
  await menu.getByRole('link', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/\/profile\/settings$/)
})

// Each old address, opened while signed out: sign in, and you land where the old address now points.
const OLD: [address: string, lands: RegExp, shows: (page: Page) => ReturnType<Page['locator']>][] = [
  ['/feedback', /\/profile\/feedback$/, (p) => p.getByRole('heading', { name: 'Send feedback', level: 2 })],
  ['/profile#my-feedback', /\/profile\/feedback#my-feedback$/, (p) => p.getByRole('heading', { name: 'My feedback', level: 2 })],
  ['/profile#alerts', /\/profile\/settings#alerts$/, (p) => p.getByRole('heading', { name: 'Phone notifications', level: 2 })],
  ['/profile#appearance', /\/profile\/settings#appearance$/, (p) => p.getByRole('heading', { name: 'Appearance', level: 2 })],
  ['/profile#tour', /\/profile\/settings#tour$/, (p) => p.getByRole('heading', { name: 'Tutorial', level: 2 })],
]
for (const [address, lands, shows] of OLD) {
  test(`${address} still works`, async ({ page }) => {
    await page.goto(address)
    await page.getByRole('button', { name: /^Rosie/ }).click()
    await expect(page).toHaveURL(lands)
    await expect(shows(page)).toBeVisible()
  })
}

test('/pin lands on Profile at #change-pin, the Set a PIN card', async ({ page, isMobile }) => {
  await page.goto('/pin')
  await page.getByRole('button', { name: /^Rosie/ }).click()
  // A laptop stays on /profile; a phone moves to the Profile page, /profile/you. Both keep the hash.
  await expect(page).toHaveURL(isMobile ? /\/profile\/you#change-pin$/ : /\/profile#change-pin$/)
  await expect(page.getByRole('heading', { name: 'You', level: 2 })).toBeVisible()
  // A sample person has a password and no PIN yet, so the card is Set a PIN.
  await expect(page.getByRole('heading', { name: 'Set a PIN' })).toBeVisible()
})

test('a signed-out link comes back to the page it asked for after sign-in, and a sign-out does not', async ({ page }) => {
  await page.goto('/yards?car=GBA303')
  await expect(page.getByRole('heading', { name: /Who's using Ottobay/ })).toBeVisible()
  await page.getByRole('button', { name: /^Rosie/ }).click()
  await expect(page).toHaveURL(/\/yards\?car=GBA303$/)
  // The link opens the car's pop-up once the yard has loaded. Wait for it: one that opens after switchPerson has
  // looked for it holds the header still, and the name menu can't be reached.
  await expect(page.getByRole('dialog', { name: /^GBA303/ })).toBeVisible()

  // Signing out on purpose goes to the picker, and the next person starts at their own home.
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await expect(page).not.toHaveURL(/car=GBA303/)
})
