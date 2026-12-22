import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import jsQR from 'jsqr'

function center(page: Page) {
  page.setDefaultTimeout(10000)
  const dialog = page.getByRole('dialog')
  const scope = page.locator('[role="dialog"], main.page-shell')
  const field = (name: string) => scope.getByLabel(name, { exact: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const document = page.getByRole('article')
  async function download() {
    const wait = page.waitForEvent('download')
    await button('Export CSV').click()
    const file = await wait
    return readFile(await file.path(), 'utf8')
  }
  return { button, field, dialog, document, download }
}

test('customer, configured catalog, quotation, workshop documents, exported schedules and QR labels', async ({
  page,
}) => {
  test.setTimeout(110000)
  const { button, field, dialog, document: sheet, download } = center(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await test.step('Replace a linear rate with a per-kg price and require the matching steel', async () => {
    await button('Catalog').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/catalog$/)
    await field('Pricing unit').selectOption('kg')
    await expect(field('Unit rate')).toHaveValue('')
    await field('Unit rate').fill('500')
    await field('Required insert').selectOption({ label: 'Box insert · SL-202' })
    await button('Fabrication rules').click()
    await field('Frame trim per cut').fill('10')
    await field('Sash overlap').fill('20')
    await field('Glass clearance per side').fill('4')
    await field('Rails per slider').fill('3')
    await button('Save catalog').click()
    await expect(page.locator('.quote-total strong')).toHaveText('₹49,080.18')
  })
  await test.step('Save two sliders and a door with sales adjustments', async () => {
    await button('Quotes').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/quotes$/)
    await button('New quote').click()
    await field('Quote name').fill('Birch annex')
    await button('New customer').click()
    await field('Customer name').fill('Ivy Example')
    await button('Save customer').click()
    await button('Create quote').click()
    await button('Increase quantity').click()
    await page.getByRole('tab', { name: 'Bill of materials' }).click()
    await page.getByLabel('Find material').fill('SL-101')
    const row = page.getByRole('row').filter({ hasText: 'Frame · top' })
    await expect(row).toContainText('4.0096 kg')
    await expect(row).toContainText('₹2,004.80')
    await button('Add door').click()
    await field('Location').fill('Porch')
    await dialog.getByRole('button', { name: 'Add door' }).click()
    await button('Pricing').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/pricing$/)
    await field('Additional labor (₹)').fill('700')
    await field('Markup (%)').fill('12')
    await field('Discount (%)').fill('5')
    await field('Tax (%)').fill('18')
    await button('Apply rates').click()
    await button('Save quote').click()
    await page.reload()
  })
  const total = await page.locator('.quote-total strong').innerText()
  await button('Preview & print').click()
  await test.step('Configure the customer document and preserve its selling total', async () => {
    await button('Report settings').click()
    await field('Company name').fill('Birch Workshop')
    await field('Installation site').fill('Sample Site 4')
    await field('Validity in days').fill('21')
    await field('Payment & terms').fill('Pay on approval')
    await field('Area unit').selectOption('ft²')
    await field('Label prefix').fill('BW')
    await field('Labels per row').selectOption('3')
    await field('Company logo').setInputFiles({
      name: 'fixture.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a7sAAAAASUVORK5CYII=',
        'base64',
      ),
    })
    await expect(button('Remove logo')).toBeVisible()
    await button('Apply settings').click()
    for (const value of ['Birch Workshop', 'Birch annex', 'Ivy Example', 'Pay on approval', 'ft²', 'Porch', total])
      await expect(sheet).toContainText(value)
    await expect(sheet).not.toContainText(/profit|labor|margin|markup/i)
    await expect(sheet.getByRole('img', { name: 'Company logo' })).toBeVisible()
  })
  await test.step('Check elevation geometry and all three spreadsheet downloads', async () => {
    await button('Elevations').click()
    await expect(sheet).toContainText('Sash 868 × 1116 mm')
    await expect(sheet).toContainText('Glass 780 × 1028 mm')
    const plan = sheet.getByRole('img', { name: 'Inside and outside tracks' })
    await expect(plan.locator('.drawing-highlight')).toHaveCSS('fill', 'rgba(0, 0, 0, 0)')
    await expect(sheet.getByRole('img', { name: 'Door swing' })).toBeVisible()
    await button('Cost analysis').click()
    await expect(sheet).toContainText(total)
    expect(await download()).toContain('"labor",700')
    await button('Purchase list').click()
    await expect(sheet).toContainText('Box insert')
    const purchase = await download()
    expect(purchase).toContain('Sliding rail')
    expect(purchase).not.toContain('Workshop assembly')
    await button('Production').click()
    const glass = sheet.getByRole('table', { name: 'W01 glass cuts' })
    await expect(glass).toContainText('780 × 1028 mm')
    await expect(sheet).toContainText('1790 mm')
    await expect(sheet).not.toContainText('₹')
    const cuts = await download()
    expect(cuts).toContain('1790,2,4.0096')
    expect(cuts).toContain('Door hinge')
    expect(cuts).not.toContain('INR')
  })
  await test.step('Save a subset checklist and read a physical unit QR from its rendered image', async () => {
    await page.getByLabel('Search designs').fill('Porch')
    await button('Only matches').click()
    await button('Installation').click()
    await expect(sheet).not.toContainText('W01')
    await expect(sheet).toContainText('Sample Site 4')
    await page.getByLabel('D01 Fix frame').check()
    await button('Save quote').click()
    await page.reload()
    await button('Preview & print').click()
    await expect(sheet).toContainText('Birch Workshop')
    await expect(sheet).toContainText(total)
    await button('Installation').click()
    await expect(page.getByLabel('D01 Fix frame')).toBeChecked()
    await expect(page.getByLabel('W01 Fix frame')).not.toBeChecked()
    await button('Labels & QR').click()
    const labels = sheet.locator('[data-unit]')
    await expect(labels).toHaveCount(3)
    await expect(sheet.locator('[data-columns="3"]')).toHaveCount(1)
    const pixels = await labels
      .nth(1)
      .locator('svg')
      .evaluate(async (svg) => {
        const img = new Image()
        img.src =
          'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 320
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, 320, 320)
        return Array.from(ctx.getImageData(0, 0, 320, 320).data)
      })
    const code = jsQR(Uint8ClampedArray.from(pixels), 320, 320)
    expect(JSON.parse(code!.data)).toMatchObject({ ref: 'BW-QT-0043-W01-2', mm: [1800, 1200] })
    expect(code!.data).not.toMatch(/Ivy|Porch|Sample Site|price/i)
  })
  await test.step('Exercise the native print event and A4 rendering for all seven reports', async () => {
    for (const name of [
      'Quotation',
      'Elevations',
      'Cost analysis',
      'Purchase list',
      'Production',
      'Installation',
      'Labels & QR',
    ]) {
      // Native print holds the tab's print state in headless Chrome. Isolate each document.
      const tab = await page.context().newPage()
      const controls = center(tab)
      await tab.goto('/')
      await controls.button('Preview & print').click()
      await controls.button(name).click()
      await expect(controls.document).toHaveAccessibleName(name)
      const pdf = await tab.pdf({ preferCSSPageSize: true, printBackground: true })
      expect(pdf.toString('ascii', 0, 4)).toBe('%PDF')
      await tab.evaluate(() => {
        window.addEventListener(
          'beforeprint',
          () => {
            document.documentElement.dataset.printed = 'yes'
          },
          { once: true },
        )
      })
      await controls.button('Print ' + name.toLowerCase()).click()
      await expect(tab.locator('html')).toHaveAttribute('data-printed', 'yes')
      await tab.close()
    }
  })
  expect(errors).toEqual([])
})

test('gallery selection, filtered pricing, empty state and narrow screen reports', async ({ page }) => {
  test.setTimeout(60000)
  const { button, document: sheet } = center(page)
  await page.goto('/')
  await button('Project gallery').click()
  await page.getByLabel('Select W02', { exact: true }).check()
  await button('Preview & print').click()
  await expect(sheet).toContainText('Selected designs · 1 of 2')
  await expect(sheet).toContainText('₹22,393.74')
  await expect(sheet).not.toContainText('W01')
  await page.getByLabel('Include W02').uncheck()
  await expect(button('Print quotation')).toBeDisabled()
  await button('Include all designs').click()
  await expect(sheet).toContainText('₹49,080.18')
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Designs (2)').click()
  await page.getByLabel('Include W02').uncheck()
  await button('Show report').click()
  for (const name of [
    'Quotation',
    'Elevations',
    'Cost analysis',
    'Purchase list',
    'Production',
    'Installation',
    'Labels & QR',
  ]) {
    await page.getByLabel('Report', { exact: true }).selectOption(name)
    await expect(sheet).toHaveAccessibleName(name)
    await expect(sheet).not.toContainText('W02')
    expect(await page.locator('.report-stage').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
  }
  await button('Back to project gallery').click()
  await expect(button('Designer')).toBeVisible()
})
