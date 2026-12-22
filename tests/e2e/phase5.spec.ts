import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

function ui(page: Page) {
  const dialog = page.getByRole('dialog')
  const view = page.locator('main.page-shell')
  const scope = page.locator('[role="dialog"], main.page-shell')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => scope.getByLabel(name, { exact: true })
  return { dialog, view, button, field }
}

test('Phase 5A: new window/door designs, catalog import & bulk edit, formulas and cutting optimization', async ({
  page,
}) => {
  test.setTimeout(90000)
  const { dialog, view, button, field } = ui(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')

  await test.step('Switch between new window & door designs and verify SVG, 3D and BOM', async () => {
    await button('Templates').click()
    await button('Casement window').click()
    await button('Apply template').click()
    await page.getByRole('tab', { name: 'Bill of materials' }).click()
    await expect(page.getByRole('table')).toContainText('Friction stay')

    await page.getByRole('tab', { name: 'Design' }).click()
    await button('Templates').click()
    await button('Top-hung awning').click()
    await button('Apply template').click()
    await expect(button('Top-hung swing plan')).toBeVisible()

    await button('Templates').click()
    await button('Double hinged door').click()
    await button('Apply template').click()
    await page.getByRole('tab', { name: 'Bill of materials' }).click()
    await expect(page.getByRole('table')).toContainText('Meeting astragal')
    await expect(page.getByRole('table')).toContainText('Flush bolt')

    await page.getByRole('tab', { name: 'Design' }).click()
    await button('Templates').click()
    await button('3-panel 3-track slider').click()
    await button('Apply template').click()
    await page.getByRole('tab', { name: '3D' }).click()
    await expect(page.getByRole('img', { name: /3D model of W01/ })).toBeVisible({ timeout: 15000 })
  })

  await test.step('Catalog CSV import, bulk rate edit and manufacturing formula', async () => {
    await button('Catalog').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/catalog$/)
    await button('Import & bulk edit').click()
    await field('Catalog import text').fill(
      'code,name,slot,width_mm,kg_per_m,unit,stock_length_mm,rate\nCU-777,Imported Mullion,divider,60,1.2,m,5800,880',
    )
    await expect(view).toContainText('1 new')
    await button('Apply import').click()
    await expect(view).toContainText('CU-777')

    await view.getByLabel('Select SL-101').check()
    await field('Rate adjustment').selectOption('percent')
    await field('Percentage delta').fill('10')
    await button('Apply to 1 selected').click()

    await button('Fabrication rules').click()
    await field('Frame cut length').fill('CUT - FRAME_TRIM')
    await expect(view).toContainText('Sample (1800×1200): 1800 mm')
    await button('Save & apply to quote').click()
    await expect(page.locator('.quote-total strong')).not.toHaveText('₹49,080.18')
  })

  await test.step('Cutting optimization report and CSV export', async () => {
    await button('Preview & print').click()
    await button('Cutting plan').click()
    const sheet = page.getByRole('article', { name: 'Cutting plan' })
    await expect(sheet).toContainText('Total stock bars')
    await expect(sheet).toContainText('Material yield')
    await page.getByLabel('Stock bar length (mm)').fill('5800')
    const wait = page.waitForEvent('download')
    await button('Export CSV').click()
    const csv = await readFile(await (await wait).path(), 'utf8')
    expect(csv).toContain('Bar #')
    expect(csv).toContain('5800')
    expect(csv).not.toContain('₹')
  })

  expect(errors).toEqual([])
})

test('Phase 5B: business settings, immutable revisions, approvals and production orders', async ({ page }) => {
  test.setTimeout(90000)
  const { dialog, view, button, field } = ui(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')

  await test.step('Configure Business settings and apply defaults to a new quote', async () => {
    await button('About this demo workspace').click()
    await button('Business settings').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/business$/)
    await field('Trading / Company name').fill('Summit Fabrication')
    await button('Quote & pricing defaults').click()
    await field('Quote number prefix').fill('SQ')
    await field('Default tax (%)').fill('18')
    await button('Save settings').click()

    await button('Quotes').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/quotes$/)
    await button('New quote').click()
    await expect(page).toHaveURL(/#\/quotes\/new$/)
    await field('Quote name').fill('Horizon Tower')
    await button('New customer').click()
    await field('Customer name').fill('Aarav Builder')
    await button('Save customer').click()
    await button('Create quote').click()
    await expect(page.locator('.quote-head')).toContainText('SQ-0043')
    await button('Save quote').click()
  })

  let r1Total = ''
  await test.step('Issue R1, approve it, modify draft for R2 and verify R1 snapshot stays unchanged', async () => {
    await button('Revisions').click()
    await field('Revision summary / change note').fill('Initial approved spec')
    await button('Issue R1').click()
    await expect(dialog).toContainText('R1')
    r1Total = await dialog.locator('strong.tabular-nums').first().innerText()

    await button('Record decision').click()
    await field('Customer PO / Approval ref').fill('PO-501')
    await button('Approve revision').click()
    await expect(dialog).toContainText('approved')
    await expect(dialog).toContainText('PO-501')

    await button('Start next draft revision').click()
    await button('Done').click()

    // Change master catalog price and widen design to verify R1 remains untouched.
    await button('Catalog').click()
    await field('Unit rate').fill('2200')
    await button('Save & apply to quote').click()

    const width = page.getByLabel('Width', { exact: true })
    await width.fill('2400')
    await width.press('Enter')
    await button('Save quote').click()

    await button('Revisions').click()
    await field('Revision summary / change note').fill('Widened opening')
    await button('Issue R2').click()
    await expect(dialog).toContainText('Compare revisions')
    await expect(dialog).toContainText('Net total delta:')
    await expect(dialog).toContainText('1800×1200 → 2400×1200 mm')

    // View frozen R1 snapshot in ReportCenter
    const viewButtons = dialog.getByRole('button', { name: 'View snapshot' })
    await viewButtons.last().click()
    await expect(page.getByRole('article')).toContainText(r1Total)
    await expect(page.getByRole('article')).toContainText('Summit Fabrication')
    await button('Back to editor').click()
  })

  await test.step('Convert approved R1 to production order and persist shop progress & payment', async () => {
    await button('Revisions').click()
    await button('Create order from R1').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/orders$/)
    await field('Customer PO number').fill('PO-501')
    await view.getByRole('button', { name: 'Create order' }).click()
    await expect(view).toContainText('ORD-0001')

    await field('Order status').selectOption('in_production')
    await view.getByLabel('W01 Cut').check()
    await field('Amount').fill('10000')
    await field('Reference').fill('NEFT-99')
    await button('Record payment').click()
    await expect(view).toContainText('NEFT-99')
    await button('Done').click()

    await page.reload()
    await button('Orders').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/orders$/)
    await expect(view).toContainText('ORD-0001')
    await view.getByRole('button', { name: /ORD-0001/ }).click()
    await expect(field('Order status')).toHaveValue('in_production')
    await expect(view.getByLabel('W01 Cut')).toBeChecked()
    await expect(view).toContainText('NEFT-99')
    await button('Done').click()
  })

  await test.step('Verify all top-nav routes, Overview dashboard, Project gallery Table view and BOM category filters', async () => {
    for (const [label, hash, heading] of [
      ['Quotes', /#\/quotes$/, 'Quotes'],
      ['Customers', /#\/customers$/, 'Customers'],
      ['Orders', /#\/orders$/, 'Production orders'],
      ['Catalog', /#\/catalog$/, 'Catalog'],
      ['Pricing', /#\/pricing$/, 'Pricing'],
      ['Costing', /#\/costing$/, 'Cost analysis'],
      ['Business', /#\/business$/, 'Business settings'],
      ['Overview', /#\/overview$/, 'Workshop & pipeline overview'],
    ] as const) {
      await button(label).click()
      await expect(dialog).toHaveCount(0)
      await expect(page).toHaveURL(hash)
      await expect(view.getByRole('heading', { name: heading })).toBeVisible()
    }

    await page.goBack()
    await expect(page).toHaveURL(/#\/business$/)
    await page.goForward()
    await expect(page).toHaveURL(/#\/overview$/)

    await expect(view).toContainText('Active pipeline')
    await expect(view).toContainText('Won value')
    await expect(view).toContainText('ORD-0001')
    await view.getByRole('button', { name: /^SQ-0043 · Horizon Tower/ }).click()

    await button('Project gallery').click()
    await button('Table view').click()
    await expect(page.getByRole('table', { name: 'Design schedule table' })).toContainText('2400 × 1200')
    await button('Grid view').click()
    await button('Designer').click()

    await page.getByRole('tab', { name: 'Bill of materials' }).click()
    const categories = page.getByRole('group', { name: 'Material categories' })
    await expect(categories.getByRole('button', { name: /^All \(/ })).toHaveAttribute('aria-pressed', 'true')
    await categories.getByRole('button', { name: /^Profiles \(/ }).click()
    const materialsTable = page.getByRole('table', { name: /Sample material costs/ })
    await expect(materialsTable.locator('th[scope="rowgroup"]', { hasText: /^Glass$/ })).toHaveCount(0)
    await categories.getByRole('button', { name: /^All \(/ }).click()
    await expect(materialsTable.locator('th[scope="rowgroup"]', { hasText: /^Glass$/ })).toHaveCount(1)
  })

  expect(errors).toEqual([])
})
