import { describe, expect, it } from 'vitest'
import Decimal from 'decimal.js'
import {
  defaultAdjustments, defaultRates, getOpenings, groupMaterials, makeDesign, priceQuote,
  splitOpening, updateOpening, type Quote,
} from '@shared'
import { parsePricing, pricingFields } from './fields'
import { combinedMaterials, materialsCsv } from './materials'

function mixedQuote(): Quote {
  return {
    id: 'mixed', number: 'QT-0001', status: 'draft', title: 'Test quote', customerId: 'test', date: '2026-01-01',
    items: [
      { ...makeDesign('W01'), quantity: 2 },
      makeDesign('D01', 'door'),
      makeDesign('W02', 'fixed'),
    ],
    rates: { ...defaultRates },
    adjustments: { markup: 12, discount: 5, tax: 10 },
  }
}

describe('quote materials', () => {
  it('lists the system and measurements of each opening in the detailed CSV', () => {
    const quote = mixedQuote()
    const item = quote.items[0]
    const split = splitOpening(item, item.id, 'vertical', 2/3)
    const [first, last] = getOpenings(split)
    const meshed = updateOpening(split, first.id, {panelCount: 3, mesh: true})
    quote.items = [updateOpening(meshed, last.id, {system:'fixed'})]
    const csv = materialsCsv(quote)
    expect(csv).toContain('"3-panel slider + mesh",2,1200,1200,"Hardware","mesh","Slider mesh","A1 · Frame"')
    expect(csv).toContain('"Fixed window",2,600,1200,"Profiles","fixedFrame"')
    expect(csv).toContain('"A2 · Fixed pane"')
  })

  it('combines scaled quantities and rounded costs across systems before adjustments', () => {
    const quote = mixedQuote()
    quote.rates.clear = 0.03
    const lines = combinedMaterials(quote)
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ rateId: 'frame', quantity: 12, amount: 13800 }),
      expect.objectContaining({ rateId: 'doorFrame', quantity: 6, amount: 7680 }),
      expect.objectContaining({ rateId: 'fixedFrame', quantity: 6, amount: 4920 }),
      expect.objectContaining({ rateId: 'hinge', quantity: 3, amount: 735, source: 'D01' }),
      expect.objectContaining({ rateId: 'screw', quantity: 80, amount: 320, source: 'W01, D01' }),
      // Four slider panes at 0.02 each, one door pane at 0.04 and one fixed pane at 0.06.
      expect.objectContaining({ rateId: 'clear', quantity: 6.564, amount: 0.18 }),
    ]))
    expect(new Set(lines.map(line => line.rateId)).size).toBe(lines.length)
    const sum = groupMaterials(lines).reduce((a, group) => a.plus(group.subtotal), new Decimal(0))
    expect(sum.toNumber()).toBe(priceQuote(quote).subtotal)
  })

  it('distinguishes missing from zero-cost parts across summary and detailed CSV', () => {
    const quote = mixedQuote()
    quote.rates.hinge = null
    quote.rates.assembly = 0
    const lines = combinedMaterials(quote)
    expect(lines.find(line => line.rateId === 'hinge')).toMatchObject({ quantity: 3, amount: null })
    expect(lines.find(line => line.rateId === 'assembly')).toMatchObject({ quantity: 4, amount: 0 })
    const groups = groupMaterials(lines)
    expect(groups.filter(group => group.incomplete).map(group => group.category)).toEqual(['Hardware'])
    const rows = materialsCsv(quote).trimEnd().split('\r\n')
    expect(rows).toHaveLength(1 + 15 + 10 + 5)
    expect(rows).toContain('"QT-0001","W01","Two-track slider",2,1800,1200,"Profiles","frame","Two-track frame","Frame","2 × 1800 + 2 × 1200 mm",12,"m",1150,13800,"Priced","SL-101",,,')
    expect(rows.find(row => row.includes('"Door hinge"'))).toContain('"Door sash","3 on the left side",3,"pc",,,"Missing rate"')
    expect(rows.find(row => row.includes('"Workshop assembly"'))).toContain('2,"pc",0,0,"Priced"')
  })

  it('quotes text, neutralizes formula prefixes and keeps one physical row per line', () => {
    const quote = mixedQuote()
    quote.items[0].code = 'A,"West"\r\nA'
    expect(materialsCsv(quote)).toContain('"A,""West"" A"')
    for (const prefix of ['=', '+', '-', '@', '  \u200b=', '＝', '＠']) {
      quote.items[0].code = prefix + 'X'
      expect(materialsCsv(quote)).toContain('"\'' + prefix + 'X"')
    }
  })
})

describe('pricing form', () => {
  const initial = pricingFields(defaultRates, defaultAdjustments)

  it('preserves blank rates as missing and treats blank percentages as zero', () => {
    const { data } = parsePricing({ ...initial, frame: '', hinge: '0', markup: '12.50', discount: '', tax: '.5' })
    expect(data?.rates).toMatchObject({ frame: null, hinge: 0 })
    expect(data?.adjustments).toEqual({ markup: 12.5, discount: 0, tax: 0.5 })
  })

  it('blocks invalid percentages and rates before the draft changes', () => {
    for (const [key, value] of [['tax', '101'], ['discount', '-1'], ['markup', '8.555'], ['fixedFrame', '1e3'], ['doorFrame', '1000001']]) {
      expect(parsePricing({ ...initial, [key]: value }).error?.id).toBe(key)
    }
  })
})
