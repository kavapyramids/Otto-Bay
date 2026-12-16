import { expect, test } from '@playwright/test'
import { openProfilePage, openTab, switchPerson } from './helpers.ts'

/** Phase 13: the KP admin (demo store only, switched on with ?admin on the first page load). */

test('the admin has seven tabs, works an Any groomer job, and no manager can see it', async ({ page }) => {
  await page.goto('/?admin')
  await page.getByRole('button', { name: /^Karlos/ }).click()

  // Lands on Office, with all seven tabs in order.
  await expect(page.getByRole('heading', { name: 'Office', level: 1 })).toBeVisible()
  const nav = page.getByRole('navigation', { name: 'Dashboards' })
  await expect(nav.getByRole('link')).toHaveText(['Office', 'My jobs', 'Map', 'Cars', 'Calendar', 'Reports', 'Staff'])
  // The seven tabs must all fit inside the screen width (375px on the phone project).
  const bar = (await nav.boundingBox())!
  expect(bar.x + bar.width).toBeLessThanOrEqual(page.viewportSize()!.width)

  // Claims the Any groomer job and finishes it like a groomer.
  await openTab(page, 'My jobs')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: /^Done today/ })).toBeVisible()

  // Its profile says who manages it.
  await openProfilePage(page, 'Profile')
  // The demo signs in by picking a name, so no Change PIN form shows and the line doesn't point at one (review fix C6).
  await expect(page.getByText('This login is managed by KP Enterprise.', { exact: true })).toBeVisible()
  await expect(page.getByText(/Change your PIN below/)).toHaveCount(0)

  // A manager sees no admin on the Staff page or in the For picker. (The Profile page has its own Switch person button, so leave it first.)
  await openTab(page, 'Office')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Tracy/ }).click()
  // Phase 26: what the admin did never names it to staff: its finished job counts, its claim and finish aren't in the feed.
  await expect(page.getByRole('heading', { name: 'Office', level: 1 })).toBeVisible()
  await expect(page.getByText(/Karlos/)).toHaveCount(0)
  await openTab(page, 'Staff')
  await expect(page.getByRole('heading', { name: 'Staff', level: 1 })).toBeVisible()
  await expect(page.getByText('Karlos')).toHaveCount(0)
  await openTab(page, 'Office')
  await page.getByRole('button', { name: 'Send a job' }).click()
  const form = page.getByRole('form', { name: 'Send a job' })
  await expect(form.getByRole('radio', { name: /^Eyad/ })).toBeVisible()
  await expect(form.getByRole('radio', { name: /^Karlos/ })).toHaveCount(0)
})

test('without ?admin there is no admin to pick', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /^Rosie/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Karlos/ })).toHaveCount(0)
})

test('a fresh load without ?admin after an admin session shows no admin and no KP group', async ({ page }) => {
  await page.goto('/?admin')
  await page.getByRole('button', { name: /^Karlos/ }).click()
  await expect(page.getByRole('heading', { name: 'Office', level: 1 })).toBeVisible()
  await switchPerson(page)
  await page.goto('/')
  await expect(page.getByRole('button', { name: /^Rosie/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Karlos/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'KP', level: 2 })).toHaveCount(0)
})
