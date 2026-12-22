import { describe, expect, it } from 'vitest'
import {
  defaultAdjustments, defaultRates, groupMaterials, makeDesign, panelGeometry, parseDimension, priceItem, priceQuote,
  quoteSchema, ratesSchema, validateDesign, type Quote,
} from '@shared'

describe('Input and geometry', () => {
  it('converts feet once, rounds to whole mm and rejects ambiguous entries', () => {
    expect(parseDimension('8f')).toBe(2438)
    expect(parseDimension('7f')).toBe(2134)
    expect(parseDimension(' 6.5 ft ')).toBe(1981)
    expect(parseDimension(' 1800 mm ')).toBe(1800)
    for (const invalid of ['', '1+2', '0', '-200', 'NaN', '5ft 6', '8e3']) {
      expect(parseDimension(invalid)).toBeNull()
    }
  })

  it('rejects invalid dimensions, codes, quantities and rates', () => {
    const d = makeDesign('W01')
    expect(validateDesign(d)).toBeNull()
    for (const invalid of [{ code: '  ' }, { quantity: 0 }, { quantity: 1.5 }, { height: -100 }, { width: 30 }]) {
      expect(validateDesign({ ...d, ...invalid })).toBeTruthy()
    }
    for (const clear of [-1, NaN, 1.003, '100', undefined]) {
      expect(ratesSchema.safeParse({ ...defaultRates, clear }).success).toBe(false)
    }
  })

  it('retains half-millimetres when splitting an odd width', () => {
    const d = { ...makeDesign('W01'), width: 1801 }
    expect(panelGeometry(d, 'left').sash.width).toBe(858.5)
    expect(panelGeometry(d, 'right').sash).toEqual({ x: 900.5, y: 42, width: 858.5, height: 1116 })
  })

  it('changes just one side of one sash and its derived cuts', () => {
    const d = makeDesign('W01')
    d.profiles.left.top = 'heavy'
    expect(panelGeometry(d, 'left').glass).toEqual({ x: 82, y: 94, width: 778, height: 1024 })
    expect(panelGeometry(d, 'right').glass).toEqual({ x: 940, y: 82, width: 778, height: 1036 })
    const result = priceItem(d, defaultRates)
    expect(result.lines.filter(l => l.rateId === 'heavy')).toMatchObject([
      { source: 'Left sash · top', quantity: 0.858, amount: 677.82 },
    ])
  })
})

describe('Illustrative INR pricing', () => {
  it('matches the hand-worked 1800 × 1200 demo window', () => {
    // 6 m frame, two 3.948 m sashes, 3.948 kg steel, two 0.806 m² panes.
    // 32 screws, 7.256 m of seals, two pulls, 13.896 m of coating and labour.
    const expected = 6900 + 4935 + 987 + 6045 + 128 + 362.8 + 1400 + 1042.2 + 2000
    const result = priceItem(makeDesign('W01'), defaultRates)
    expect(result.missing).toEqual([])
    expect(result.total).toBe(expected)
    expect(result.total).toBe(23800)
    expect(groupMaterials(result.lines).map(group => group.subtotal))
      .toEqual([11835, 987, 6045, 128, 362.8, 1400, 3042.2])
  })

  it('rounds a half-paise up per line, then multiplies takeoff and cost just once', () => {
    const d = { ...makeDesign('W01'), width: 1805 }
    const rates = { ...defaultRates, frame: 0.5 } // 6.01 m × ₹0.50 = ₹3.005
    const single = priceItem(d, rates)
    const pair = priceItem({ ...d, quantity: 2 }, rates)
    expect(single.lines[0].amount).toBe(3.01)
    expect(pair.total).toBe(single.total * 2)
    expect(pair.lines).toEqual(single.lines.map(line => ({
      ...line, quantity: line.quantity * 2, amount: line.amount! * 2,
    })))
  })

  it('uses the selected glazing, hardware and finish only', () => {
    const d = makeDesign('W01')
    const result = priceItem({ ...d, glass: 'tinted', handle: 'lever', finish: 'white' }, {
      ...defaultRates, clear: null, pull: null, graphite: null,
    })
    expect(result.missing).toEqual([])
    expect(result.total).toBe((2380000 + 96720 + 33000 - 27792) / 100)
  })

  it('distinguishes unpriced and free materials across a saved quote', () => {
    const quote: Quote = {
      id: 'q1', customerId: 'c1', title: 'Demo', date: '2026-12-17', number: 'Q01', status: 'draft',
      items: [makeDesign('W01'), makeDesign('W02')], rates: { ...defaultRates, pull: null }, adjustments: defaultAdjustments,
    }
    const saved = quoteSchema.parse(JSON.parse(JSON.stringify(quote)))
    expect(priceQuote(saved)).toMatchObject({ total: 44800, missing: ['pull'] })
    const hardware = groupMaterials(priceItem(saved.items[0], saved.rates).lines)
      .find(group => group.category === 'Hardware')
    expect(hardware).toMatchObject({ subtotal: 0, incomplete: true })
    expect(priceQuote({ ...saved, rates: { ...saved.rates, pull: 0 } })).toMatchObject({ total: 44800, missing: [] })
    expect(priceQuote({ ...saved, rates: defaultRates })).toMatchObject({ total: 47600, missing: [] })
    expect(saved.rates.pull).toBeNull()
  })
})
