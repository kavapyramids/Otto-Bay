import { expect, test, type Locator, type Page } from '@playwright/test'
import { openTab, pickFor, pickPriority, switchPerson, unfold } from './helpers.ts'

// Not a check: `PHASE36_SHOTS=docs/handoffs/screens/phase-36 npx playwright test --project=desktop phase-36-shots` writes the Phase 36
// pictures (laptop 1280 and phone 375, light; dark for the status chips and one Send a job; animations off).
const shots = process.env.PHASE36_SHOTS

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Office|My jobs|Map|Groomers' jobs)$/ })).toBeVisible()
}
const dialog = (page: Page) => page.locator('dialog[open]').last()

/** The whole viewport, then the open panel scrolled to its end when it is taller than its box. */
async function snap(page: Page, base: string, name: string) {
  await page.screenshot({ path: `${base}-${name}.png` })
  const d = dialog(page)
  if (!(await d.count())) return
  const more = await d.evaluate((el) => {
    const before = el.scrollTop
    el.scrollTop = el.scrollHeight
    return el.scrollTop > before
  })
  if (more) await page.screenshot({ path: `${base}-${name}-end.png` })
  await d.evaluate((el) => (el.scrollTop = 0))
}

async function openPanel(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  return page.getByRole('form', { name: 'Send a job' })
}
const send = (form: Locator, to: string) => form.getByRole('button', { name: `Send to ${to}` }).click()
const car = (form: Locator) => form.getByLabel('Car', { exact: true })

/** Finish the Now card, picking a bay for each car of a Move car on the way. */
async function finishNow(page: Page, stopAt?: string) {
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Finish', exact: true }).click()
  const fin = page.getByRole('dialog', { name: /^Finish/ })
  if (stopAt) return fin
  for (let i = 0; i < 3 && (await fin.getByRole('button', { name: 'Pick a bay' }).count()); i++) {
    await fin.getByRole('button', { name: 'Pick a bay' }).first().click()
    await page.getByLabel('Choose from a list').selectOption({ index: 1 })
  }
  await fin.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Finished')
}

/** Charlie's sample jobs come first in his queue: work through them until the Now card is the one sent. */
async function workUntil(page: Page, text: string) {
  const now = page.getByRole('region', { name: 'Now' })
  for (let i = 0; i < 8 && !(await now.getByText(text).count()); i++) {
    await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
    await finishNow(page)
  }
}

/** Back to the sample data: the demo keeps its data in the browser. */
async function fresh(page: Page) {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.clear()
    localStorage.setItem('gb-tour-off', '1')
  })
  await page.goto('/')
}

async function sendAs(page: Page, to: string, fill: (form: Locator) => Promise<void>) {
  const form = await openPanel(page)
  await fill(form)
  await pickFor(form, to)
  await pickPriority(form, 'high')
  await send(form, to)
  await expect(page.getByRole('status')).toContainText('Sent to')
}
const moveCar = (rego: string, to: string, where?: string, back?: string) => async (form: Locator) => {
  await form.getByRole('button', { name: 'Move car', exact: true }).click()
  await car(form).fill(rego)
  await form.getByLabel('To').selectOption(to)
  if (where) await form.getByLabel('Where').fill(where)
  if (back) {
    await form.getByRole('button', { name: 'Add a car to bring back' }).click()
    await car(form).nth(1).fill(back)
  }
}
const fillTank = (rego: string) => async (form: Locator) => {
  await form.getByRole('button', { name: 'Fill tank', exact: true }).click()
  await car(form).fill(rego)
  await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Half' }).click()
}
const service = (rego: string) => async (form: Locator) => {
  await form.getByRole('button', { name: 'Service', exact: true }).click()
  await car(form).fill(rego)
  await form.getByLabel('Job details').fill('Replace wiper blades')
}

for (const scheme of ['light', 'dark'] as const)
  for (const [size, viewport] of [['laptop', { width: 1280, height: 900 }], ['phone', { width: 375, height: 812 }]] as const)
    test(`pictures: ${scheme} ${size}`, async ({ page }, info) => {
      test.skip(!shots || info.project.name !== 'desktop')
      test.setTimeout(240_000)
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.setViewportSize(viewport)
      await page.addInitScript(() => {
        const css = document.createElement('style')
        css.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'
        document.addEventListener('DOMContentLoaded', () => document.head.append(css))
      })
      const base = `${shots}/${size}-${scheme}`
      const light = scheme === 'light'

      await page.goto('/')
      await signInAs(page, 'Rosie')

      // Send a job, the mock-up's states a to l.
      let form = await openPanel(page)
      await car(form).fill('GBA202')
      await snap(page, base, 'send-a-groom')
      if (light) {
        await form.getByLabel('Fill the tank too').check()
        await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Full' }).click()
        await snap(page, base, 'send-b-groom-tank')
        await form.getByRole('button', { name: 'Fill tank' }).click()
        await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Full' }).click()
        await snap(page, base, 'send-c-fill-tank')
        await form.getByRole('button', { name: 'Move car' }).click()
        await form.getByLabel('To').selectOption('st-david')
        await snap(page, base, 'send-d-move-car')
        await form.getByLabel('To').selectOption('other')
        await form.getByLabel('Where').fill('The panel shop')
        await snap(page, base, 'send-e-another-place')
        await form.getByLabel('To').selectOption('st-david')
        await form.getByRole('button', { name: 'Add a car to bring back' }).click()
        await form.getByLabel('Car', { exact: true }).nth(1).fill('GBA101')
        await snap(page, base, 'send-f-bring-back')
        await form.getByRole('button', { name: 'Service', exact: true }).click()
        await pickFor(form, 'Any mechanic')
        await form.getByLabel('Job details').fill('Replace wiper blades')
        await snap(page, base, 'send-g-service')
        await form.getByRole('button', { name: 'Other' }).click()
        await snap(page, base, 'send-h-other')
        await car(form).fill('GB')
        await snap(page, base, 'send-i-car-picker')
        // Refusals: the same job twice, a car that has been picked up, a Move car for a car not on the list.
        // The first Escape closes the car list, the second the panel.
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        form = await openPanel(page)
        await car(form).fill('GBA202')
        await form.getByRole('button', { name: 'Fill tank' }).click()
        await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Full' }).click()
        await send(form, 'Any groomer')
        await expect(page.getByRole('status')).toContainText('Sent to')
        form = await openPanel(page)
        await form.getByRole('button', { name: 'Fill tank' }).click()
        await car(form).fill('GBA202')
        await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Full' }).click()
        await send(form, 'Any groomer')
        await expect(form.getByRole('alert')).toBeVisible()
        await snap(page, base, 'send-j-refused-twice')
        await form.getByRole('button', { name: 'Move car' }).click()
        await car(form).fill('ZZZ999')
        await send(form, 'Any groomer')
        await expect(form.getByRole('alert')).toBeVisible()
        await snap(page, base, 'send-l-refused-unlisted')
        await page.keyboard.press('Escape')
        // A sold car that was picked up takes no job.
        await page.goto('/yards?car=GBA303')
        await dialog(page).getByRole('button', { name: 'Picked up' }).click()
        await page.getByRole('alertdialog').getByRole('button', { name: 'Picked up' }).click()
        await page.goto('/office')
        form = await openPanel(page)
        await car(form).fill('GBA303')
        await send(form, 'Any groomer')
        await expect(form.getByRole('alert')).toBeVisible()
        await snap(page, base, 'send-k-refused-picked-up')
        await page.keyboard.press('Escape')
      } else {
        await page.keyboard.press('Escape')
      }

      // The For list for each job type: only the sides the job can go to, the shared queue first in each.
      for (const [name, label] of [['groom', 'Groom'], ['fill-tank', 'Fill tank'], ['move-car', 'Move car'], ['service', 'Service'], ['other', 'Other']] as const) {
        form = await openPanel(page)
        await form.getByRole('button', { name: label, exact: true }).click()
        await snap(page, base, `send-for-${name}`)
        await page.keyboard.press('Escape')
      }

      // A Service job and a Move car, so the status chips, key, pop-up and Finish pictures have something to show.
      form = await openPanel(page)
      await form.getByRole('button', { name: 'Service', exact: true }).click()
      await car(form).fill('GBB404')
      await form.getByLabel('Job details').fill('Replace wiper blades')
      await pickFor(form, 'Any mechanic')
      await send(form, 'Any mechanic')
      await expect(page.getByRole('status')).toContainText('Sent to')

      await openTab(page, 'Map')
      await snap(page, base, 'map-key')
      await page.getByRole('group', { name: 'Show cars by status' }).getByRole('button', { name: /, [1-9]\d* cars?$/ }).first().click()
      await snap(page, base, 'map-key-filtered')
      await page.goto('/yards?car=GBB404')
      await expect(dialog(page)).toBeVisible()
      await snap(page, base, 'car-popup')

      // The board with both groups, in both schemes.
      await signInAs(page, 'Tracy')
      await unfold(page, 'Cars that need service')
      await page.screenshot({ path: `${base}-board-both-groups.png`, fullPage: true })

      if (!light) return
      // Finish: a Move car with a bay still to pick, the picker, picked, two cars, Another place; and a Fill tank.
      await page.goto('/')
      await signInAs(page, 'Rosie')
      form = await openPanel(page)
      await form.getByRole('button', { name: 'Move car' }).click()
      await car(form).fill('GBA101')
      await form.getByLabel('To').selectOption('st-david')
      await pickFor(form, 'Charlie')
      await send(form, 'Charlie')
      await expect(page.getByRole('status')).toContainText('Sent to')
      await signInAs(page, 'Charlie')
      await workUntil(page, 'GBA101')
      await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
      await snap(page, base, 'my-jobs-groomer')
      await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Finish', exact: true }).click()
      const fin = page.getByRole('dialog', { name: /Finish: Move car/ })
      await snap(page, base, 'finish-a-bay-not-picked')
      await fin.getByRole('button', { name: 'Pick a bay' }).click()
      await snap(page, base, 'finish-b-bay-picker')
      await page.getByLabel('Choose from a list').selectOption({ index: 1 })
      await snap(page, base, 'finish-c-bay-picked')

      // Finish: two cars, Another place, Fill tank (each from the sample data, so the Now card is the job sent).
      for (const [name, to, fill, ask] of [
        ['finish-d-two-cars', 'Charlie', moveCar('GBB616', 'st-david', undefined, 'GBA101'), 'GBB616'],
        ['finish-e-another-place', 'Charlie', moveCar('GBB616', 'other', 'The panel shop'), 'GBB616'],
        ['finish-f-fill-tank', 'Charlie', fillTank('GBB505'), 'GBB505'],
      ] as const) {
        await fresh(page)
        await signInAs(page, 'Rosie')
        await sendAs(page, to, fill)
        await signInAs(page, 'Charlie')
        await workUntil(page, ask)
        await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
        await finishNow(page, name)
        await snap(page, base, name)
        await page.keyboard.press('Escape')
      }

      // A mechanic: the Any mechanic queue.
      await fresh(page)
      await signInAs(page, 'Rosie')
      await sendAs(page, 'Any mechanic', service('GBB404'))
      await signInAs(page, 'Kiz')
      await openTab(page, 'My jobs')
      await snap(page, base, 'my-jobs-service')

      // Everything done once, so the board, History and Reports have each new type.
      await fresh(page)
      await signInAs(page, 'Rosie')
      await sendAs(page, 'Charlie', fillTank('GBB505'))
      await sendAs(page, 'Charlie', moveCar('GBA101', 'st-david'))
      await sendAs(page, 'Any mechanic', service('GBB404'))
      await sendAs(page, 'Any mechanic', service('GBB616'))
      await signInAs(page, 'Tracy')
      await unfold(page, 'Cars that need service')
      await page.screenshot({ path: `${base}-board.png`, fullPage: true })
      // The Mechanics group scrolls sideways inside its own row on a laptop: scroll it to the end.
      // On a phone the lanes are folds under the headings, so there is nothing to scroll.
      const mechLanes = page.getByRole('region', { name: 'Mechanics lanes' })
      if (await mechLanes.count()) {
        await mechLanes.evaluate((el) => (el.scrollLeft = el.scrollWidth))
        await page.screenshot({ path: `${base}-board-service-lane.png` })
      }
      await signInAs(page, 'Charlie')
      await workUntil(page, 'GBB505')
      await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
      await finishNow(page)
      await workUntil(page, 'GBA101')
      await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
      await finishNow(page)
      await signInAs(page, 'Kiz')
      await openTab(page, 'My jobs')
      await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
      await finishNow(page)
      await signInAs(page, 'Tracy')
      await page.goto('/history')
      await page.screenshot({ path: `${base}-history.png` })
      await page.goto('/reports')
      await page.screenshot({ path: `${base}-reports-departments.png`, fullPage: true })
      await page.getByRole('region', { name: 'By person' }).scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${base}-reports-by-person.png` })
      await page.goto('/staff')
      await page.screenshot({ path: `${base}-staff-branch-manager.png`, fullPage: true })
      await page.getByRole('button', { name: 'Manage Eyad' }).click()
      await page.getByRole('button', { name: 'Change Eyad' }).click()
      await snap(page, base, 'staff-change-details-department')
      await page.keyboard.press('Escape')
      await page.goto('/?mia')
      await switchPerson(page)
      await page.getByRole('button', { name: /^Mia/ }).click()
      await openTab(page, 'Staff')
      await page.screenshot({ path: `${base}-staff-department-manager.png`, fullPage: true })

      // Change details for a mechanic: the department is fixed text.
      await signInAs(page, 'Tracy')
      await openTab(page, 'Staff')
      await page.getByRole('button', { name: 'Manage Hemi' }).click()
      await page.getByRole('button', { name: 'Change Hemi' }).click()
      await snap(page, base, 'staff-change-details-mechanic')
      // Make Kiz the Service department manager, then look at the Staff page as Kiz.
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Manage Kiz' }).click()
      await page.getByRole('button', { name: 'Change Kiz' }).click()
      await page.getByLabel('Role').selectOption('team_manager')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await signInAs(page, 'Kiz')
      await openTab(page, 'Staff')
      await page.screenshot({ path: `${base}-staff-service-manager.png`, fullPage: true })
      await page.getByRole('button', { name: 'Add a person' }).click()
      await snap(page, base, 'staff-service-manager-add')
      await page.keyboard.press('Escape')

      // The first-time tour on the board step (Tracy), with the tour switched back on.
      await page.evaluate(() => {
        localStorage.removeItem('gb-tour-off')
        localStorage.removeItem('gb-tours')
      })
      await page.goto('/')
      await signInAs(page, 'Tracy')
      await expect(page.getByRole('dialog', { name: /./ }).getByRole('heading', { name: 'Send a job' })).toBeVisible()
      await page.getByRole('dialog', { name: /./ }).getByRole('button', { name: 'Next' }).click()
      await expect(page.getByRole('dialog', { name: /./ }).getByRole('heading', { name: 'The board' })).toBeVisible()
      await page.waitForTimeout(600)
      await page.screenshot({ path: `${base}-tour-board.png` })
    })
