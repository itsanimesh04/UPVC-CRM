import { test, expect, type Page } from '@playwright/test'

function controls(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const choose = async (name: string, option: string) => {
    await page.getByRole('combobox', { name, exact: true }).click()
    await page.getByRole('option', { name: option, exact: true }).click()
  }
  return { button, choose, dialog: page.getByRole('dialog'), total: page.locator('.item-total strong') }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('edit SVG dimensions, change glass, swap a handle, edit sash scope and undo/redo at zoom', async ({ page }) => {
  const { button, choose, dialog, total } = controls(page)
  const drawing = page.getByRole('group', { name: /W01 two-panel slider/ })
  const leftPane = drawing.getByRole('button', { name: 'Left glass' }).locator('rect').first()
  const leftHandle = drawing.getByRole('button', { name: 'Left handle' })
  const paneStop = drawing.locator('linearGradient[id$="pane"] stop').first()

  await expect(total).toHaveText('₹26,686.44')
  await expect(drawing).toHaveAttribute('aria-label', 'W01 two-panel slider, 1800 × 1200 mm')
  await expect(leftPane).toHaveAttribute('width', '778')
  await expect(paneStop).toHaveAttribute('stop-color', '#c7e7fd')
  await expect(leftHandle.locator('path')).toHaveCount(0)

  await button('Edit width').click()
  await page.getByLabel('Inline width').fill('2100')
  await page.getByLabel('Inline width').press('Enter')
  await expect(page.getByLabel('Width',{exact:true})).toHaveValue('2100')
  await expect(drawing).toHaveAttribute('aria-label', 'W01 two-panel slider, 2100 × 1200 mm')
  await expect(button('Edit width')).toContainText('2100 mm')
  await expect(leftPane).toHaveAttribute('width', '928')
  const resized = await total.innerText()
  expect(resized).not.toBe('₹26,686.44')

  await button('Left glass').click()
  await choose('Glass','6 mm tinted')
  await button('Cancel').click()
  await expect(total).toHaveText(resized)
  await expect(paneStop).toHaveAttribute('stop-color', '#c7e7fd')

  await button('Left glass').click()
  await choose('Glass','6 mm tinted')
  await button('Apply').click()
  await expect(paneStop).toHaveAttribute('stop-color', '#7596a9')
  const tinted = await total.innerText()
  expect(tinted).not.toBe(resized)
  await button('Undo').click()
  await expect(total).toHaveText(resized)
  await expect(paneStop).toHaveAttribute('stop-color', '#c7e7fd')
  await button('Redo').click()
  await expect(total).toHaveText(tinted)
  await expect(paneStop).toHaveAttribute('stop-color', '#7596a9')

  await button('Zoom in').click()
  await leftHandle.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await choose('Handle','Lever handle')
  await button('Apply').click()
  await expect(leftHandle.locator('path')).toHaveCount(1)
  await expect(total).not.toHaveText(tinted)
  const changed = await total.innerText()
  await button('Undo').click()
  await expect(total).toHaveText(tinted)
  await expect(leftHandle.locator('path')).toHaveCount(0)
  await button('Redo').click()
  await expect(total).toHaveText(changed)
  await expect(leftHandle.locator('path')).toHaveCount(1)

  await button('Fit window').click()
  await button('Left sash top').click()
  await choose('Profile','Heavy')
  await choose('Apply to','All sides of left panel')
  await button('Apply').click()
  await page.getByRole('tab',{name:'Bill of materials'}).click()
  const cuts = page.getByRole('row').filter({hasText:'Two-track frame'})
  await expect(cuts).toHaveCount(4)
  await expect(cuts.first()).toContainText('2.1 m')
  await expect(page.getByRole('rowheader').filter({hasText:'6 mm tinted'})).toHaveCount(2)
  await expect(page.getByRole('rowheader').filter({hasText:'Lever handle'})).toHaveCount(2)
  await expect(page.getByRole('rowheader').filter({hasText:'Heavy sash'})).toHaveCount(4)
  await expect(page.getByRole('rowheader').filter({hasText:'Heavy sash'}).first()).toContainText('Left sash')
  await expect(page.getByRole('rowheader').filter({hasText:'Standard sash'}).first()).toContainText('Right sash')

  await button('Undo').click()
  await expect(page.getByRole('rowheader').filter({hasText:'Heavy sash'})).toHaveCount(0)
  await expect(total).toHaveText(changed)
  await button('Redo').click()
  await expect(page.getByRole('rowheader').filter({hasText:'Heavy sash'})).toHaveCount(4)
})

test('scale quantities once and warn, save, reopen and repair missing rates', async ({ page }) => {
  const { button, total, dialog } = controls(page)
  await button('Increase quantity').click()
  await expect(total).toHaveText('₹53,372.88')
  await page.getByRole('tab',{name:'Bill of materials'}).click()
  await expect(page.getByRole('row').filter({hasText:'Two-track frame'}).first()).toContainText('3.6 m')
  await expect(page.getByRole('row').filter({hasText:'Two-track frame'}).first()).toContainText('₹4,140')
  await expect(page.getByRole('row').filter({hasText:'Corner screw'}).filter({hasText:'Left sash'}).first()).toContainText('32 pc')
  await expect(page.getByRole('row').filter({hasText:'Workshop assembly'})).toContainText('2 pc')
  await expect(page.getByRole('row').filter({hasText:'Workshop assembly'})).toContainText('₹4,000')
  await button('Edit rates').click()
  await page.getByLabel('Two-track frame rate').clear()
  await button('Apply rates').click()
  await expect(total).toHaveText('₹39,572.88')
  await button('Save quote').click()
  await expect(dialog).toContainText('Missing rates')
  await expect(dialog).toContainText('Two-track frame')
  await button('Cancel').click()
  await button('Save quote').click()
  await button('Save anyway').click()
  await page.reload()
  await expect(total).toHaveText('₹39,572.88')
  await button('Preview & print').click()
  await expect(page.getByText('Incomplete pricing')).toBeVisible()
  await button('Back to editor').click()
  await button('Save quote').click()
  await button('Open pricing').click()
  await button('Reset sample rates').click()
  await button('Apply rates').click()
  await expect(total).toHaveText('₹53,372.88')
  await button('Save quote').click()
  await expect(dialog).toHaveCount(0)
})

test('keep the selected window visible on mobile after reload, preview and resize', async ({ page }) => {
  await page.setViewportSize({width:390,height:844})
  const { button, dialog } = controls(page)
  const selected = page.locator('.item-row[data-selected="true"]')
  await expect(button('Add window')).toBeInViewport()
  await button('Add window').click()
  await dialog.getByLabel('Location').fill('Study')
  await dialog.getByLabel('Floor').fill('2')
  await dialog.getByLabel('Notes').fill('East elevation')
  await dialog.getByLabel('Width').fill('1499')
  await dialog.getByRole('button',{name:'Add window'}).click()
  await expect(button('Add window')).toBeInViewport()
  await expect(selected).toBeInViewport({ratio: 1})
  await button('Bronze').click()
  await button('Save quote').click()
  await page.reload()
  await expect(selected).toContainText('Study')
  await expect(selected).toBeInViewport({ratio: 1})
  await expect(page.getByLabel('Location')).toHaveValue('Study')
  await expect(button('Bronze')).toHaveAttribute('aria-pressed','true')
  await button('Preview & print').click()
  await expect(page.getByRole('article')).toContainText('East elevation')
  await expect(page.getByRole('article')).toContainText('1499 × 1200 mm')
  await expect(page.getByRole('article')).toContainText('Floor 2')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390)
  await button('Back to editor').click()
  await expect(selected).toBeInViewport({ratio: 1})
  await page.setViewportSize({width:1280,height:720})
  await expect(selected).toBeInViewport({ratio: 1})
  await page.setViewportSize({width:390,height:844})
  await expect(selected).toBeInViewport({ratio: 1})
})

test('keeps frame swatches above item total and Add window visible across viewports', async ({ page }) => {
  const swatches = page.getByRole('group', { name: 'Frame finish' }).getByRole('button')
  const addWindow = page.getByRole('button', { name: 'Add window', exact: true })

  for (const viewport of [
    { width: 1024, height: 600 },
    { width: 1280, height: 640 },
    { width: 1024, height: 680 },
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1918, height: 906 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(addWindow).toBeInViewport()
    const metrics = await page.evaluate(() => {
      const fields = document.querySelector('.inspector-fields')!
      const fieldsRect = fields.getBoundingClientRect()
      const totalRect = document.querySelector('.item-total')!.getBoundingClientRect()
      const swatchRects = [...document.querySelectorAll('.swatches button')].map(el => el.getBoundingClientRect())
      return {
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        fieldsScrollHeight: fields.scrollHeight,
        fieldsClientHeight: fields.clientHeight,
        fieldsBottom: fieldsRect.bottom,
        totalTop: totalRect.top,
        swatchRects: swatchRects.map(r => ({ top: r.top, bottom: r.bottom })),
      }
    })
    expect(metrics.scrollWidth).toBe(viewport.width)
    expect(metrics.scrollHeight).toBe(viewport.height)
    expect(metrics.fieldsScrollHeight).toBeLessThanOrEqual(metrics.fieldsClientHeight)
    expect(metrics.swatchRects).toHaveLength(4)
    for (const swatch of metrics.swatchRects) {
      expect(swatch.bottom + 5).toBeLessThanOrEqual(metrics.fieldsBottom)
      expect(swatch.bottom + 5).toBeLessThanOrEqual(metrics.totalTop)
    }
  }

  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(addWindow).toBeInViewport()
    const box = await addWindow.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
    const tBox = await page.locator('.item-total').boundingBox()
    expect(tBox).not.toBeNull()
    for (const swatch of await swatches.all()) {
      const sBox = await swatch.boundingBox()
      expect(sBox).not.toBeNull()
      expect(sBox!.y + sBox!.height + 5).toBeLessThanOrEqual(tBox!.y)
    }
  }
})

test('on tablet the materials list scrolls independently of the properties and total', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  const total = page.locator('.item-total')
  await expect(total).toBeInViewport({ ratio: 1 })
  await page.getByRole('tab', { name: 'Bill of materials' }).click()
  await expect(total).toBeInViewport({ ratio: 1 })
  const materials = page.getByRole('region', { name: 'Bill of materials' })
  await materials.getByText('Workshop assembly').scrollIntoViewIfNeeded()
  await expect(materials.getByText('Workshop assembly')).toBeInViewport()
  await expect(page.getByRole('tab', { name: 'Design' })).toBeInViewport({ ratio: 1 })
  await expect(total).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('open and rotate a 3D slider, then edit its actual glass and check the SVG and BOM', async ({ page }) => {
  const { button, choose, total, dialog } = controls(page)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const model = page.getByRole('img', { name: '3D model of W01, 1800 × 1200 mm' })
  await expect(model).toHaveCount(0)
  await page.getByRole('tab', { name: '3D' }).click()
  await expect(model).toBeVisible({ timeout: 15000 })
  const opening = page.getByRole('slider', { name: 'Opening' })
  await opening.press('End')
  await expect(opening).toHaveValue('100')
  await model.press('ArrowLeft')
  await button('Reset view').click()
  await expect(opening).toHaveValue('0')
  await expect(button('Undo')).toBeDisabled()
  const box = (await model.boundingBox())!
  await model.click({ position: { x: box.width * .34, y: box.height * .5 } })
  await expect(dialog.getByRole('heading', { name: 'Glass' })).toBeVisible()
  await choose('Glass', '6 mm tinted')
  await button('Apply').click()
  await expect(total).toHaveText('₹27,653.64')
  await page.getByRole('tab', { name: 'Design' }).click()
  await expect(page.getByRole('combobox', { name: 'Glass' })).toContainText('6 mm tinted')
  await page.getByRole('tab', { name: 'Bill of materials' }).click()
  await expect(page.getByRole('rowheader').filter({hasText: '6 mm tinted'})).toHaveCount(2)
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  expect(errors).toEqual([])
})
