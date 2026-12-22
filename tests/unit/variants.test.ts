import { describe, expect, it } from 'vitest'
import {
  adjustmentsSchema, defaultRates, designPanels, makeDesign, panelGeometry, priceItem,
  priceQuote, quoteSchema, ratesSchema,
} from '@shared'

const example = {
  id: 'demo', number: 'QT-0001', title: 'Sample', customerId: 'c1', date: '2026-12-17',
  items: [makeDesign('W01', 'fixed'), makeDesign('D01', 'door')],
  rates: defaultRates,
}

describe('Demo systems', () => {
  it('fits one fixed pane directly to the frame without charging for sashes or handles', () => {
    const fixed = makeDesign('W01', 'fixed')
    expect(designPanels(fixed)).toEqual(['left'])
    expect(panelGeometry(fixed, 'left').glass).toEqual({ x: 42, y: 42, width: 1716, height: 1116 })
    const { lines, total, missing } = priceItem(fixed, {
      ...defaultRates, frame: null, standard: null, pull: null, reinforcement: null,
    })
    // 6 m of frame and coating, 1.9151 m² glass, 5.664 m of seal and one assembly.
    expect(lines.map(l => [l.rateId, l.quantity, l.amount])).toEqual([
      ['fixedFrame', 6, 4920], ['clear', 1.9151, 7181.63], ['gasket', 5.664, 283.2],
      ['graphite', 6, 450], ['assembly', 1, 2000],
    ])
    expect(total).toBe(14834.83)
    expect(missing).toEqual([])
  })

  it('prices one full-width door sash, three hinges and one handle per door', () => {
    const door = makeDesign('D01', 'door')
    expect(designPanels(door)).toEqual(['left'])
    expect(door).toMatchObject({ width: 900, height: 2100, hinge: 'left', handle: 'lever' })
    expect(panelGeometry(door, 'left')).toEqual({
      sash: { x: 42, y: 42, width: 816, height: 2016 },
      glass: { x: 82, y: 82, width: 736, height: 1936 },
    })
    // 5.664 m of sash, 2.832 kg steel, 1.4249 m² glass, 5.344 m seal and 11.664 m coat.
    const { lines, total } = priceItem(door, defaultRates)
    expect(lines.map(l => [l.rateId, l.quantity, l.amount])).toEqual([
      ['doorFrame', 6, 7680], ['standard', 5.664, 3540], ['reinforcement', 2.832, 708],
      ['clear', 1.4249, 5343.38], ['screw', 16, 64], ['gasket', 5.344, 267.2],
      ['lever', 1, 865], ['hinge', 3, 735], ['graphite', 11.664, 874.8], ['assembly', 1, 2000],
    ])
    expect(total).toBe(22077.38)
    const pair = priceItem({ ...door, hinge: 'right', quantity: 2 }, defaultRates)
    expect(pair.total).toBe(44154.76)
    expect(pair.lines.find(l => l.rateId === 'hinge')).toMatchObject({
      detail: '3 on the right side', quantity: 6, amount: 1470,
    })
  })

  it('upgrades v1 slider quotes without overriding custom, free or missing rates', () => {
    const item = { ...makeDesign('W01'), name: undefined, system: undefined, hinge: undefined }
    const rates = { ...defaultRates, frame: 900, graphite: 0, pull: null }
    const json = JSON.stringify({ ...example, items: [item], rates }, (key, value) =>
      ['doorFrame', 'fixedFrame', 'hinge'].includes(key) ? undefined : value,
    )
    const quote = quoteSchema.parse(JSON.parse(json))
    expect(quote.items[0]).toMatchObject({ system: 'slider', hinge: 'left', name: '' })
    expect(designPanels(quote.items[0])).toEqual(['left', 'right'])
    expect(quote.rates).toEqual(rates)
    expect(quote.adjustments).toEqual({ markup: 0, discount: 0, tax: 0 })
    expect(priceQuote(quote)).toMatchObject({ missing: ['pull'], total: 19857.8 })
    expect(ratesSchema.parse({ ...rates, hinge: null, fixedFrame: 0 }))
      .toMatchObject({ hinge: null, fixedFrame: 0 })
  })
})

describe('Quote percentages', () => {
  it('marks up the subtotal, discounts that amount and taxes the balance', () => {
    const adjustments = { markup: 12.5, discount: 7.25, tax: 18 }
    const quote = quoteSchema.parse({ ...example, adjustments })
    expect(priceQuote(quote)).toEqual({
      materials: 31587.41, fabrication: 5324.8, waste: 0, cost: 36912.21,
      selling: 41526.24, net: 38515.59, profit: 1603.38, margin: 4.16,
      subtotal: 36912.21, markup: 4614.03, discount: 3010.65, tax: 6932.81,
      total: 45448.4, missing: [],
    })
  })

  it('rounds half a paise up at each step and keeps missing rates visible', () => {
    const rates = { ...defaultRates, fixedFrame: 0, clear: null, gasket: 0, graphite: 0, assembly: 0.01 }
    const adjustments = { markup: 50, discount: 50, tax: 50 }
    const quote = quoteSchema.parse({ ...example, items: [example.items[0]], rates, adjustments })
    expect(priceQuote(quote)).toEqual({
      materials: 0, fabrication: 0.01, waste: 0, cost: 0.01,
      selling: 0.02, net: 0.01, profit: null, margin: null,
      subtotal: 0.01, markup: 0.01, discount: 0.01, tax: 0.01, total: 0.02, missing: ['clear'],
    })
  })

  it('accepts zero through 100 percent with no more than two decimal places', () => {
    const valid = { markup: 0, discount: 99.99, tax: 100 }
    expect(adjustmentsSchema.safeParse(valid).success).toBe(true)
    for (const invalid of [-0.01, 100.01, 12.345, null, NaN, '5']) {
      for (const key of Object.keys(valid)) {
        expect(adjustmentsSchema.safeParse({ ...valid, [key]: invalid }).success).toBe(false)
      }
    }
  })
})
