import { expect, test } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** The Map tab opens on the drawn map; the list of bays by section is one tap away (Karlos, 26 Nov 2026). */

async function signInAs(page: import('@playwright/test').Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

test('the Map tab opens on the drawn map; List shows bays by section and a tapped car shows its panel; Map draws it again', async ({ page, isMobile }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'List', exact: true }).click()
  const list = page.getByRole('group', { name: 'Moorhouse yard bays' })
  await expect(list.getByRole('heading', { name: 'Left fence' })).toBeVisible()
  const fits = await page.evaluate(() => {
    const el = document.querySelector('[aria-label="Moorhouse yard bays"]')!
    return document.documentElement.scrollWidth <= document.documentElement.clientWidth && el.scrollWidth <= el.clientWidth
  })
  expect(fits, 'sideways scroll').toBe(true)

  const row = list.getByRole('button', { name: /GBA202/ })
  await row.scrollIntoViewIfNeeded()
  if (isMobile) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
  await row.click()
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  // The same pop-up as on the map; its heading takes focus, and Escape puts focus back on the row.
  const panel = page.getByRole('heading', { name: 'GBA202, bay M1-2' })
  await expect(page.getByRole('dialog', { name: 'GBA202, bay M1-2' })).toBeVisible()
  await expect(panel).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row).toBeFocused()

  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' })).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('a link to a car lands on its row in the list', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gb-yard-view', 'list'))
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await page.goto('/yards?car=GBA303')
  const row = page.getByRole('group', { name: 'Moorhouse yard bays' }).getByRole('button', { name: /GBA303/ })
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toBeInViewport()
  await expect(page.getByText('Toyota Hilux').last()).toBeVisible()
})
