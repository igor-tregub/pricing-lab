import { expect, test, type APIRequestContext } from '@playwright/test'

/**
 * README screenshots (not a test): SCREENSHOTS=1 BASE_URL=http://localhost:8001 npx playwright test screenshots
 * Run against a freshly started container; it adds demo segments and one experiment, then captures each screen.
 */
test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to capture README screenshots')
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

const OUT = '../Docs/screenshots'

async function segment(request: APIRequestContext, name: string, rules: object[]): Promise<number> {
  const all = (await (await request.get('/api/segments')).json()) as { segment_id: number; name: string }[]
  const found = all.find((s) => s.name === name)
  if (found) return found.segment_id
  return (await (await request.post('/api/segments', { data: { name, rules } })).json()).segment_id
}

test('capture screens', async ({ page, request }) => {
  test.setTimeout(300_000)
  const uk = await segment(request, 'UK senders', [{ attribute: 'send_country', op: 'eq', value: 'UK' }])
  await segment(request, 'Young (under 30)', [{ attribute: 'age', op: 'lt', value: 30 }])
  await segment(request, 'High value', [{ attribute: 'avg_amount_eur', op: 'gt', value: 600 }])

  const exp = await (
    await request.post('/api/experiments', {
      data: {
        name: 'UK FX ±15 bps',
        segment_ids: [uk],
        control_share: 0.4,
        variants: [
          { name: 'A', share: 0.3, overrides: [{ fx_delta_bps: 15 }] },
          { name: 'B', share: 0.3, overrides: [{ fx_delta_bps: -15 }] },
        ],
        duration_days: 28,
        prereg: {
          hypothesis: 'A 15 bps higher FX margin in the UK raises GP per customer; a 15 bps cut does not pay for itself.',
          guardrails: ['send_rate', 'churn'],
          decision_rule: { mde_rel: 0.03 },
        },
      },
    })
  ).json()
  await request.post(`/api/experiments/${exp.experiment_id}/run`)

  const shot = async (path: string, file: string, ready: () => Promise<void>, fullPage = false) => {
    await page.goto(path)
    await ready()
    await page.waitForTimeout(800) // let charts finish their entry animation
    await page.screenshot({ path: `${OUT}/${file}.jpg`, quality: 80, type: 'jpeg', fullPage })
  }

  await shot('/customers', 'customers', () => expect(page.getByRole('table')).toBeVisible())
  await shot('/pricing', 'pricing', () => expect(page.getByLabel('UK→PL fee')).toBeVisible())
  await shot('/segments', 'segments', async () => {
    await page.goto('/segments')
    for (const name of ['UK senders', 'Young (under 30)', 'High value']) await page.getByLabel(`Compare ${name}`).check()
    await expect(page.getByRole('heading', { name: 'Overlap' })).toBeVisible()
  }, true)
  await shot('/experiments/new', 'experiment-setup', () => expect(page.getByText('1. Name and who is in it')).toBeVisible())
  await shot(`/experiments/${exp.experiment_id}`, 'experiment-readout', () => expect(page.getByText('Variant A vs control')).toBeVisible(), true)
  await shot('/clustering', 'clustering', async () => {
    await page.getByLabel('Number of clusters (k)').selectOption('4')
    await page.getByRole('button', { name: 'Run clustering' }).click()
    await expect(page.getByRole('region', { name: 'Cluster 1' })).toBeVisible({ timeout: 120_000 })
    await expect(page.getByText('Working out the elbow')).toBeHidden({ timeout: 120_000 })
  }, true)
  await shot('/market', 'market-model', () => expect(page.getByText('How the model works')).toBeVisible())
})
