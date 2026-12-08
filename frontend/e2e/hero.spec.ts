import { expect, test } from '@playwright/test'

/** The demo path: a segment, a +15 bps experiment on it, and its readout. */
test('segment → experiment → readout', async ({ page }) => {
  const tag = Date.now().toString(36) // names are unique, so the test can run again on the same data
  const segment = `UK all ${tag}`

  // 1. Segment: send_country eq UK
  await page.goto('/segments')
  await page.getByRole('link', { name: 'New segment' }).click()
  await page.getByLabel('Name').fill(segment)
  await page.getByRole('button', { name: 'Add rule' }).click()
  await page.getByLabel('Rule 1 attribute').selectOption('send_country')
  await page.getByLabel('Rule 1 operator').selectOption('eq')
  await page.getByLabel('Rule 1 value').selectOption('UK')
  await page.getByRole('button', { name: 'Save segment' }).click()
  await expect(page).toHaveURL(/\/segments$/)
  await expect(page.getByRole('link', { name: segment, exact: true })).toBeVisible()

  // 2. Experiment: bulk +15 bps, pre-registered, 28 days
  await page.goto('/experiments/new')
  await page.getByLabel('Name', { exact: true }).fill(`UK FX +15 bps ${tag}`)
  await page.getByLabel(segment).check()
  await page.getByRole('button', { name: 'Add change to A' }).click() // a new rule: all corridors, FX margin, ± amount
  await page.getByLabel('A rule 1 value').fill('15')
  await page.getByLabel('Hypothesis').fill('A 15 bps higher FX margin in the UK raises GP per customer without hurting send rate.')
  await page.getByLabel('Minimum detectable effect').fill('3')
  await page.getByLabel('Duration', { exact: true }).selectOption('28')

  const run = page.getByRole('button', { name: 'Run experiment' })
  await expect(run).toBeEnabled()
  await run.click()

  // 3. Readout: a verdict badge and the ground-truth toggle
  await expect(page).toHaveURL(/\/experiments\/\d+$/)
  await expect(page.getByRole('region', { name: 'Result' }).getByRole('heading', { name: /Variant A vs control/ })).toBeVisible()
  await expect(page.getByText(/^(Scale|Hold|Stop|Unclear)$/).first()).toBeVisible()
  const truth = page.getByRole('button', { name: 'Reveal ground truth' })
  await expect(truth).toBeVisible()
  await truth.click()
  await expect(page.getByText('CI contains the truth')).toBeVisible()
})
