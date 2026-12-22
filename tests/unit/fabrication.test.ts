import { describe, expect, it } from 'vitest'
import {
  bindDesign,
  customerLines,
  defaultExtras,
  frameInside,
  getOpenings,
  hingeCount,
  makeDesign,
  masterSchema,
  panelBoxes,
  priceItem,
  priceQuote,
  quoteSchema,
  sampleMaster,
  snapshot,
  splitOpening,
  updateOpening,
  type Design,
  type Quote,
} from '@shared'
import { combinedMaterials, materialsCsv } from '@/features/pricing/materials'

function example(items: Design[] = [makeDesign('W01')]): Quote {
  return quoteSchema.parse({
    id: 'sample',
    number: 'QT-0001',
    title: 'Workshop check',
    customerId: 'example',
    date: '2026-12-18',
    items,
    ...snapshot(sampleMaster),
  })
}

describe('Configurable sample fabrication', () => {
  it('calculates cuts, mass and fasteners for a hand-checked 1800 by 1200 slider', () => {
    const { items, book, rates } = example()
    const { lines, total } = priceItem(items[0], rates, book)
    const cuts = (id: string) => lines.filter((l) => l.rateId === id)
    expect(cuts('frame').map((l) => l.length)).toEqual([1800, 1800, 1200, 1200])
    expect(cuts('frame')[0]).toMatchObject({ pieces: 1, quantity: 1.8, weight: 2.016, amount: 2070 })
    // 1800 - 24 mm trimmed, at 0.5 kg/m and ₹250/kg.
    expect(cuts('reinforcement')).toHaveLength(12)
    expect(cuts('reinforcement')[0]).toMatchObject({ length: 1776, weight: 0.888, amount: 222 })
    // Two 858 × 1116 sashes. A 40 mm rail on each side leaves 778 × 1036.
    expect(cuts('standard').map((l) => l.length)).toEqual([858, 858, 1116, 1116, 858, 858, 1116, 1116])
    expect(cuts('clear')[0]).toMatchObject({ quantity: 0.806, amount: 3022.5 })
    expect(cuts('bead')[0]).toMatchObject({ pieces: 2, length: 778, quantity: 1.556 })
    expect(cuts('interlock')).toHaveLength(1)
    expect(cuts('interlock')[0]).toMatchObject({ pieces: 2, length: 1116 })
    expect(cuts('rollerScrew').map((l) => l.quantity)).toEqual([4, 4])
    expect(cuts('silicone')[0].quantity).toBe(1)
    expect(total).toBe(26686.44)
    const pair = priceItem({ ...items[0], quantity: 2 }, rates, book)
    expect(pair.total).toBe(53372.88)
    expect(pair.lines[0]).toMatchObject({ length: 1800, pieces: 2, quantity: 3.6, weight: 4.032, amount: 4140 })
  })

  it('uses a shared divider only once and allows complete separate frames', () => {
    const fixed = makeDesign('W01', 'fixed')
    const split = splitOpening(fixed, fixed.id, 'vertical')
    const quote = example([split])
    const [left, right] = getOpenings(quote.items[0])
    expect(left.design.inner).toEqual(['right'])
    expect(frameInside(right.design)).toEqual({ x: 29, y: 42, width: 829, height: 1116 })
    const amount = (id: string) => combinedMaterials(quote).find((l) => l.rateId === id)
    expect(amount('assembly')?.quantity).toBe(1)
    expect(amount('divider')).toMatchObject({ quantity: 1.2, pieces: 1 })
    expect(amount('fixedFrame')).toMatchObject({ quantity: 6, pieces: 6 })
    quote.book!.definitions.parts.find((p) => p.id === 'divider')!.width = 42
    const narrower = bindDesign(split, quote.book)
    expect(frameInside(getOpenings(narrower)[1].design).x).toBe(21)
    quote.book!.definitions.rules.shared = false
    expect(amount('divider')).toBeUndefined()
    expect(amount('assembly')?.quantity).toBe(2)
    expect(amount('fixedFrame')).toMatchObject({ quantity: 8.4, pieces: 8 })
  })

  it('applies a compatible part to exactly one rail and restores the base for another system', () => {
    const { book, rates } = snapshot(sampleMaster)
    const track = book.definitions.parts.find((p) => p.code === 'AR-201')!
    const slider = bindDesign(
      { ...makeDesign('W01'), seriesId: 'ridge-slider', picks: { 'frame-left': track.id } },
      book,
    )
    expect(panelBoxes(slider)[0].sash).toMatchObject({ x: 54, width: 852 })
    const cuts = priceItem(slider, rates, book).lines.filter((l) => l.rateId === track.id)
    expect(cuts).toHaveLength(1)
    expect(cuts[0]).toMatchObject({ length: 1200, weight: 1.656, amount: 1704 })
    const other = bindDesign(updateOpening(slider, slider.id, { seriesId: 'grove-slider' }), book)
    expect(other.picks).toEqual({})
    expect(frameInside(other).x).toBe(42)
    expect(priceItem(other, rates, book).lines.some((l) => l.rateId === track.id)).toBe(false)
  })

  it('preserves snapshots across rate and hardware changes, with counts available to the drawing', () => {
    const master = structuredClone(sampleMaster)
    const door = makeDesign('D01', 'door')
    const old = snapshot(master)
    master.lists[0].rates.hinge = 500
    master.definitions.parts.find((p) => p.id === 'hinge')!.count = 4
    const updated = snapshot(master)
    const before = bindDesign(door, old.book),
      after = bindDesign(door, updated.book)
    expect(hingeCount(before)).toBe(3)
    expect(hingeCount(after)).toBe(4)
    expect(
      priceItem(after, updated.rates, updated.book).total - priceItem(before, old.rates, old.book).total,
    ).toBeCloseTo(1265)
  })

  it('rejects invalid catalog data and profile changes that would leave no glass', () => {
    const master = structuredClone(sampleMaster)
    master.definitions.parts[1].code = master.definitions.parts[0].code.toLowerCase()
    expect(masterSchema.safeParse(master).success).toBe(false)
    const q = example([{ ...makeDesign('W01'), width: 720, panelCount: 7 }])
    q.book!.definitions.parts.find((p) => p.id === 'standard')!.width = 75
    expect(quoteSchema.safeParse(q).success).toBe(false)
    expect(masterSchema.safeParse({ ...sampleMaster, lists: [] }).success).toBe(false)
  })
})

describe('Internal costs and customer prices', () => {
  it('charges wastage on materials alone, then adds job costs once and targets margin before discount', () => {
    const q = example()
    q.extras = { waste: 5, labor: 800, transport: 400, installation: 1500, target: 20 }
    q.adjustments = { markup: 0, discount: 5, tax: 18 }
    // (26686.44 + 23644.24 × 5% + 2700) / 0.8, then 5% discount and tax.
    expect(priceQuote(q)).toEqual({
      materials: 23644.24,
      fabrication: 3042.2,
      subtotal: 26686.44,
      waste: 1182.21,
      cost: 30568.65,
      markup: 7642.16,
      selling: 38210.81,
      discount: 1910.54,
      net: 36300.27,
      tax: 6534.05,
      total: 42834.32,
      profit: 5731.62,
      margin: 15.79,
      missing: [],
    })
    expect(customerLines(q)).toEqual([{ amount: 38210.81, unit: 38210.81 }])
    q.adjustments.discount = 100
    expect(priceQuote(q)).toMatchObject({ total: 0, profit: -30568.65, margin: null })
  })

  it('allocates the last paise once even if all part rates are intentionally zero', () => {
    const q = example([makeDesign('W01'), makeDesign('W02'), makeDesign('D01', 'door')])
    for (const id of Object.keys(q.rates)) q.rates[id] = 0
    q.extras = { ...defaultExtras, transport: 100 }
    expect(customerLines(q).map((l) => l.amount)).toEqual([33.33, 33.34, 33.33])
    expect(priceQuote(q)).toMatchObject({ cost: 100, profit: 0, margin: 0, missing: [] })
    q.rates.roller = null
    expect(priceQuote(q)).toMatchObject({ total: 100, profit: null, margin: null, missing: ['roller'] })
    expect(materialsCsv(q)).toContain('"Missing rate","SL-125",2,,')
  })
})
