import { describe, it, expect } from 'vitest'
import {
  currentMaster,
  masterSchema,
  sampleMaster,
  samplePaper,
  snapshot,
  makeDesign,
  panelBoxes,
  quoteSchema,
  priceItem,
  priceQuote,
  splitOpening,
  type Design,
  type Master,
} from '@shared'
import { area, glassList, reportScope, reportCsv, purchasing, labelUnits, sizeOf, dateLabel } from './scope'

function example(items: Design[] = [makeDesign('W01')], master: Master = sampleMaster) {
  return quoteSchema.parse({
    id: 'house',
    number: 'QT-1234',
    title: 'Birch annex',
    customerId: 'example',
    date: '2026-12-18',
    items,
    ...snapshot(master),
  })
}

describe('Fabrication settings', () => {
  it('checks kg, piece and length pricing with separate sash, glass, frame and insert allowances', () => {
    const master = structuredClone(sampleMaster)
    const { parts, rules } = master.definitions
    Object.assign(rules, { frameTrim: 10, glassGap: 4, overlap: 20, railCount: 3 })
    parts.find((p) => p.id === 'frame')!.priceBy = 'kg'
    parts.find((p) => p.id === 'runner')!.priceBy = 'pc'
    parts.find((p) => p.id === 'reinforcement')!.priceBy = 'm'
    Object.assign(master.lists[0].rates, { frame: 500, runner: 75, reinforcement: 100 })
    const { items, book, rates } = example([{ ...makeDesign('W01'), quantity: 2 }], master)
    const item = items[0]
    // 1716 mm + 20 mm overlap, split into two. Subtract two 40 mm faces and two 4 mm gaps.
    const [first, second] = panelBoxes(item)
    expect(first.sash.width).toBe(868)
    expect(second.sash.x - first.sash.x).toBe(848)
    expect(first.glass).toMatchObject({ width: 780, height: 1028 })
    const { lines } = priceItem(item, rates, book)
    const line = (id: string) => lines.find((l) => l.rateId === id)
    // (1800 - 10) mm × 1.12 kg/m × 2 × ₹500/kg
    expect(line('frame')).toMatchObject({
      length: 1790,
      pieces: 2,
      weight: 4.0096,
      quantity: 4.0096,
      amount: 2004.8,
    })
    expect(line('reinforcement')).toMatchObject({ length: 1766, pieces: 2, quantity: 3.532, amount: 353.2 })
    expect(line('runner')).toMatchObject({ length: 1716, pieces: 6, quantity: 6, amount: 450 })
    expect(item.width).toBe(1800)
    expect(masterSchema.safeParse(master).success).toBe(true)
    parts.find((p) => p.id === 'frame')!.kg = 0
    expect(masterSchema.safeParse(master).success).toBe(false)
  })

  it('applies insert choices to one edge and required pairings to compatible profiles only', () => {
    const master = structuredClone(sampleMaster)
    const { parts } = master.definitions
    const insert = parts.find((p) => p.name === 'Box insert')!
    const item = { ...makeDesign('W01'), picks: { 'steel-sash-0-top': insert.id } }
    const check = () => {
      const q = example([item], master)
      return priceItem(q.items[0], q.rates, q.book).lines.filter((l) => l.rateId === insert.id)
    }
    expect(check().map((l) => l.source)).toEqual(['Left sash · top'])
    parts.find((p) => p.id === 'frame')!.insertId = insert.id
    expect(check()).toHaveLength(5)
    parts.find((p) => p.id === 'standard')!.insertId = 'reinforcement'
    expect(check()).toHaveLength(4)
    insert.seriesId = 'ridge-slider'
    expect(masterSchema.safeParse(master).success).toBe(false)
  })

  it('upgrades the editable parts list without adding rail costs or cuts to a saved snapshot', () => {
    const old = structuredClone(sampleMaster)
    old.definitions.parts = old.definitions.parts.filter((p) => p.id !== 'runner')
    delete old.definitions.rules.railCount
    const saved = example([makeDesign('W01')], old)
    const upgraded = currentMaster(masterSchema.parse(old))
    expect(masterSchema.safeParse(upgraded).success).toBe(true)
    expect(currentMaster(upgraded)).toEqual(upgraded)
    expect(upgraded.definitions.rules.railCount).toBe(2)
    expect(purchasing(saved).some((l) => l.rateId === 'runner')).toBe(false)
    expect(priceQuote(saved)).toEqual(priceQuote(example()))
  })
})

describe('Reporting a saved quote', () => {
  it('reconciles three separate extracts to the full quote down to the last paisa', () => {
    const q = example([
      { ...makeDesign('W01'), quantity: 2 },
      makeDesign('D01', 'door'),
      makeDesign('W02', 'fixed'),
    ])
    q.adjustments = { markup: 12.5, tax: 18, discount: 7.25 }
    q.extras = { labor: 120.58, installation: 837.63, transport: 412.67, waste: 3.21, target: null }
    const all = reportScope(q, new Set(q.items.map((i) => i.id)))
    expect(all.amounts).toEqual(priceQuote(q))
    const individual = q.items.map((i) => reportScope(q, new Set([i.id])))
    expect(individual.map((s) => s.prices[0])).toEqual(all.prices)
    for (const k of [
      'cost',
      'tax',
      'total',
      'profit',
      'waste',
      'markup',
      'discount',
      'net',
      'selling',
      'materials',
    ] as const) {
      expect(individual.reduce((n, s) => n + Math.round(s.amounts[k]! * 100), 0)).toBe(
        Math.round(all.amounts[k]! * 100),
      )
    }
    expect(purchasing(q).reduce((n, l) => n + Math.round(l.amount! * 100), 0)).toBe(
      Math.round(all.amounts.materials * 100),
    )
    expect(reportScope(q, new Set()).amounts.total).toBe(0)
  })

  it('preserves provisional status, separates workshop data and neutralizes spreadsheet formulas', () => {
    const q = example([{ ...makeDesign('W01'), location: ' =2+2' }, makeDesign('D01', 'door')])
    q.rates.hinge = null
    const selected = reportScope(q, new Set([q.items[0].id]))
    expect(selected.amounts.profit).toBeNull()
    expect(selected.amounts.missing).toEqual(['hinge'])
    expect(reportCsv('Cost analysis', selected)).toContain('Incomplete')
    const shop = reportCsv('Production', selected)
    expect(shop).not.toMatch(/D01|Amount INR|Rate INR|Profit/)
    expect(shop).toContain("' =2+2")
    const purchase = reportCsv('Purchase list', reportScope(q, new Set(q.items.map((i) => i.id))))
    expect(purchase).toContain('Missing')
    expect(purchase).not.toContain('Workshop assembly')
    expect(purchase).toContain('Sliding rail')
  })

  it('counts glass by opening and labels by physical unit, with deterministic page boundaries', () => {
    const single = makeDesign('W01')
    const split = splitOpening(single, single.id, 'vertical')
    const q = example([{ ...split, quantity: 61 }, makeDesign('D01', 'door')])
    q.paper = { ...samplePaper, prefix: 'LB' }
    const glass = glassList(q.items[0], q)
    expect(glass.map((l) => l.ref)).toEqual(['A1 · P1', 'A1 · P2', 'A2 · P1', 'A2 · P2'])
    expect(glass.every((l) => l.qty === 61)).toBe(true)
    expect(labelUnits(q, 60, 60).map((l) => l.ref)).toEqual(['LB-QT-1234-W01-61', 'LB-QT-1234-D01-1'])
    expect(labelUnits(q, 0, 60)).toHaveLength(60)
    expect(area([single], 'ft²')).toBe('23.25 ft²')
    expect(dateLabel(q.date, 14)).toBe('1 Jan 2027')
    expect(sizeOf(single)).not.toBe(sizeOf({ ...single, width: 1525 }))
  })
})
