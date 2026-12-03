import { expect, test, type Page } from '@playwright/test'
import { justAfterYardMidnight, openAccountMenu, openProfilePage, switchPerson, yardDayAhead } from './helpers.ts'

/** Phase 15: feedback (demo store). Rosie sends, the demo admin (Karlos, signed in as the admin, opened with ?admin) reads and replies. Eyad is a plain groomer and reads nothing. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(page.locator('#account-button')).toBeVisible()
}

async function menuLink(page: Page, name: string) {
  await openAccountMenu(page)
  await page.locator('#account-menu').getByRole('link', { name }).click()
}

/** Feedback inbox is a row on Profile, not in the name menu. */
async function openInbox(page: Page) {
  await menuLink(page, 'Profile')
  await page.getByRole('navigation', { name: 'Profile' }).getByRole('link', { name: /^Feedback inbox/ }).click()
}

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
const dot = (page: Page) => page.locator('#account-button').getByText('new reply to your feedback')

test('a named send, a reply and a status from a reader, and the sender sees the dot, the reply and the status', async ({ page }) => {
  await page.goto('/?admin')
  await signInAs(page, 'Rosie')
  await openProfilePage(page, 'Feedback')
  await expect(page.getByRole('heading', { name: 'Send feedback', level: 2 })).toBeVisible()
  await page.getByRole('radio', { name: 'Bug' }).check()
  await page.getByLabel('Your feedback').fill('The map is slow on my phone')
  await expect(page.getByText('27 / 1000')).toBeVisible()
  await page.getByRole('button', { name: 'Send feedback' }).click()
  await expect(page.getByRole('status')).toHaveText("Thanks. We've got it. Replies to named feedback show under My feedback on your Profile.")
  await expect(page.getByRole('link', { name: 'See My feedback' })).toBeVisible()
  await expect(page.getByRole('status')).toBeFocused()
  expect(await noSideways(page)).toBe(true)

  await signInAs(page, 'Karlos')
  await openInbox(page)
  await expect(page.getByRole('heading', { name: 'Feedback inbox', level: 1 })).toBeVisible()
  const item = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Rosie' }) })
  await expect(item.getByText('The map is slow on my phone')).toBeVisible()
  await item.getByLabel('Reply to Rosie').fill('We are on it')
  await item.getByRole('button', { name: 'Send reply' }).click()
  await expect(item.getByText('We are on it')).toBeVisible()
  await item.getByRole('group', { name: /^Status for/ }).getByRole('button', { name: 'Working on it' }).click()
  await expect(item.getByRole('button', { name: 'Working on it', pressed: true })).toBeVisible()
  expect(await noSideways(page)).toBe(true)

  await signInAs(page, 'Rosie')
  await expect(dot(page)).toHaveCount(1)
  await openProfilePage(page, 'Feedback')
  const mine = page.locator('#my-feedback')
  await expect(mine.getByText('The map is slow on my phone')).toBeVisible()
  await expect(mine.getByText('Working on it', { exact: true })).toBeVisible()
  await expect(mine.getByText('We are on it')).toBeVisible()
  await expect(mine.getByText('Karlos (KP),', { exact: false })).toBeVisible()
  await expect(dot(page)).toHaveCount(0)
  await page.reload()
  await expect(dot(page)).toHaveCount(0)
  expect(await noSideways(page)).toBe(true)
})

test('an anonymous send shows the notice and the same thanks, is not in the sender My feedback, and reaches the inbox only the next yard day', async ({ page }) => {
  await page.clock.install({ time: Date.now() })
  await page.goto('/?admin')
  await signInAs(page, 'Martin')
  await openProfilePage(page, 'Feedback')
  await page.getByLabel('Your feedback').fill('Please tell us sooner when the yard changes')
  await page.getByRole('checkbox', { name: 'Keep it anonymous' }).check()
  await expect(page.getByText("Anonymous feedback is saved without your name or the time, only the day. We can't reply to it, but we'll still read it and fix it. If very few people used the app that day, or your words give you away, people may still guess it was you. The people who run Ottobay's servers could still work out when it was sent and who sent it.")).toBeVisible()
  await page.getByRole('button', { name: 'Send feedback' }).click()
  await expect(page.getByRole('status')).toHaveText("Thanks. We've got it. Replies to named feedback show under My feedback on your Profile.")
  await expect(page.getByRole('link', { name: 'See My feedback' })).toBeVisible()

  await openProfilePage(page, 'Feedback')
  await expect(page.locator('#my-feedback').getByText("Nothing sent yet. Anonymous feedback isn't listed here.")).toBeVisible()

  // The same yard day: the reader doesn't see it yet, and the inbox says when it will show.
  await signInAs(page, 'Karlos')
  await openInbox(page)
  await expect(page.getByText("Anonymous feedback shows here the day after it's sent.")).toBeVisible()
  await expect(page.getByText('Please tell us sooner when the yard changes')).toHaveCount(0)

  // Past yard midnight: there it is, as Anonymous, with no reply box.
  await page.clock.fastForward(justAfterYardMidnight(yardDayAhead(1)) - Date.now())
  await openInbox(page)
  const item = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Anonymous' }) })
  await expect(item.getByText('Please tell us sooner when the yard changes')).toBeVisible()
  await expect(item.getByRole('button', { name: 'Send reply' })).toHaveCount(0)
  await expect(item.getByRole('textbox')).toHaveCount(0)
  expect(await noSideways(page)).toBe(true)
})

test('only the admin reads feedback: Eyad and Rosie have no inbox link and are sent away from the inbox', async ({ page }) => {
  await page.goto('/?admin')
  for (const name of ['Rosie', 'Eyad']) {
    await signInAs(page, name)
    await openAccountMenu(page)
    await expect(page.locator('#account-menu').getByRole('link', { name: 'Settings' })).toBeVisible()
    await expect(page.locator('#account-menu').getByRole('link', { name: 'Send feedback' })).toHaveCount(0)
    await expect(page.locator('#account-menu').getByRole('link', { name: 'Feedback inbox' })).toHaveCount(0)
    await page.locator('#account-menu').getByRole('link', { name: 'Profile' }).click()
    await expect(page.getByRole('navigation', { name: 'Profile' }).getByRole('link', { name: /Feedback inbox/ })).toHaveCount(0)
    await page.goto('/feedback/inbox')
    await expect(page).not.toHaveURL(/feedback\/inbox/)
    await expect(page.getByRole('heading', { name: 'Feedback inbox' })).toHaveCount(0)
    await page.goto('/?admin')
  }
})
