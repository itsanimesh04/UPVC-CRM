import { expect, test } from '@playwright/test'
import { defaultRates, makeDesign, money, priceItem, sampleBook } from '../../shared'

test('create a customer, price two sliders, reopen the quote and print it', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.addInitScript(() => {
    let calls = 0
    window.print = () => { document.documentElement.dataset.printCalls = String(++calls) }
  })

  const customer = 'Riya Mehta'
  const title = 'Willow Cottage'
  const email = 'riya@example.com'
  const design = {
    ...makeDesign('W01'), location: 'Living room', width: 2438, height: 2134,
    glass: 'tinted' as const, quantity: 2,
  }
  const total = money(priceItem(design, defaultRates, sampleBook.book).total)
  const unitPrice = money(priceItem({ ...design, quantity: 1 }, defaultRates, sampleBook.book).total)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const view = page.locator('main.page-shell')
  const overlay = page.locator('vite-error-overlay')

  await page.goto('/')
  await expect(page).toHaveTitle('Sill · Window quotations')
  await expect(overlay).toHaveCount(0)

  await test.step('Start a quote for the new customer', async () => {
    await button('Customers').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/customers$/)
    await view.getByRole('button', { name: 'New customer' }).click()
    await view.getByLabel('Customer name').fill(customer)
    await view.getByLabel('Email').fill(email)
    await view.getByLabel('Phone').fill('0000000043')
    await view.getByLabel('Address').fill('42 Willow Lane, Pune')
    await button('Save customer').click()
    const row = view.getByRole('row').filter({ hasText: customer })
    await row.getByRole('button', { name: 'New quote' }).click()
    await view.getByLabel('Quote name').fill(title)
    await button('Create quote').click()
    await expect(view).toHaveCount(0)
  })

  await test.step('Enter dimensions in feet and verify the priced materials', async () => {
    const width = page.getByLabel(/^Width\b/i)
    const height = page.getByLabel(/^Height\b/i)
    await width.fill('8f')
    await width.press('Enter')
    await expect(width).toHaveValue('2438')
    await height.fill('7f')
    await height.press('Enter')
    await expect(height).toHaveValue('2134')
    await page.getByRole('combobox', { name: 'Glass', exact: true }).click()
    await page.getByRole('option', { name: '6 mm tinted' }).click()
    await button('Increase quantity').click()
    await page.getByRole('tab', { name: 'Bill of materials' }).click()
    const materials = page.getByRole('table', { name: 'Sample material costs for W01' })
    await expect(materials.getByRole('rowheader').filter({ hasText: '6 mm tinted' })).toHaveCount(2)
    const itemTotal = materials.getByRole('row').filter({ hasText: 'Item total' })
    await expect(itemTotal.getByText(total, { exact: true })).toBeVisible()
    await button('Save quote').click()
  })

  await test.step('Reopen the saved quote and verify the print content', async () => {
    await page.reload()
    await expect(overlay).toHaveCount(0)
    await button('Quotes').click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#\/quotes$/)
    await view.getByRole('button', { name: /Maple Residence/ }).click()
    await expect(page.getByRole('heading', {name: 'Maple Residence'})).toBeVisible()
    await button('Quotes').click()
    await view.getByRole('button', { name: title }).click()
    await expect(page.getByLabel('Width', {exact: true})).toHaveValue('2438')
    await expect(page.getByLabel('Height', {exact: true})).toHaveValue('2134')
    await expect(page.getByLabel('Quantity', {exact: true})).toHaveValue('2')
    await expect(page.getByRole('combobox', {name: 'Glass'})).toContainText('6 mm tinted')
    await page.getByRole('tab', { name: 'Bill of materials' }).click()
    await expect(page.getByRole('table').getByRole('row').filter({hasText: 'Item total'})).toContainText(total)
    await button('Preview & print').click()
    const preview = page.getByRole('article')
    await expect(preview.getByRole('heading', { name: title })).toBeVisible()
    await expect(preview.getByText('Demo quotation', { exact: true })).toBeVisible()
    await expect(preview.getByText(customer)).toBeVisible()
    await expect(preview.getByText(email)).toBeVisible()
    const windows = preview.getByRole('table', { name: 'Quoted windows' })
    await expect(windows.getByRole('img', { name: 'W01 two-panel slider, 2438 × 2134 mm' })).toBeVisible()
    await expect(windows).toContainText('Living room')
    await expect(windows).toContainText('6 mm tinted')
    await expect(windows.getByRole('cell')).toHaveText(['2', unitPrice, total])
    const subtotal = preview.locator('section').filter({ hasText: 'Sample subtotal' })
    await expect(subtotal.getByText(total, { exact: true })).toBeVisible()
    await button('Print quotation').click()
    await expect(page.locator('html')).toHaveAttribute('data-print-calls', '1')
  })

  await expect(overlay).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the print shortcut includes the dimension still being edited', async ({ page }) => {
  await page.goto('/')
  const width = page.getByLabel('Width', { exact: true })
  await width.fill('2100')
  await width.press('Control+p')
  const preview = page.getByRole('article')
  await expect(preview.getByText('Demo quotation', {exact: true})).toBeVisible()
  await expect(preview.getByRole('img', {name: 'W01 two-panel slider, 2100 × 1200 mm'})).toBeVisible()
  await page.getByRole('button', {name: 'Back to editor'}).click()
  await expect(width).toHaveValue('2100')
})

test('search quotes, duplicate and remove windows, inspect track layout and quote breakdown', async ({ page }) => {
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const view = page.locator('main.page-shell')

  await button('Quotes').click()
  await expect(dialog).toHaveCount(0)
  await view.getByLabel('Filter by customer').selectOption({ label: 'Tara Iyer' })
  await expect(view.getByRole('button', { name: /Cedar Studio/ })).toBeVisible()
  await expect(view.getByRole('button', { name: /Maple Residence/ })).toHaveCount(0)
  await view.getByLabel('Filter by customer').selectOption('')
  await view.getByLabel('Search').fill('Orchard')
  await expect(view.getByRole('button', { name: /Orchard House/ })).toBeVisible()
  await button('Back to designer').click()

  await button('Two-track layout').click()
  await expect(dialog).toContainText('Two-track slider')
  await button('Cancel').click()

  await button('W02 options').click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  await expect(page.locator('.item-row')).toHaveCount(3)
  await button('W03 options').click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await button('W02 options').click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await expect(page.locator('.item-row')).toHaveCount(1)
  await button('W01 options').click()
  await expect(page.getByRole('menuitem', { name: 'Remove' })).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')

  await button('View breakdown').click()
  await expect(dialog).toContainText('Quote breakdown')
  await dialog.getByRole('button', { name: /W01/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Bill of materials' })).toHaveAttribute('aria-selected', 'true')
})
