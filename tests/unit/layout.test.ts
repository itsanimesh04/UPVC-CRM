import { describe, expect, it } from 'vitest'
import {
  cloneDesign, defaultRates, designGlassSummary, designLabel, designSchema, getDividers,
  getOpenings, makeDesign, mergeDivider, panelBoxes, panelGeometry, priceItem, profileAt,
  quoteSchema, resizeDivider, splitOpening, updateOpening, validateDesign, type Design,
} from '@shared'

describe('Opening layout', () => {
  it('keeps original IDs, measures nested partitions in absolute mm and preserves metadata', () => {
    const root = { ...makeDesign('W01'), quantity: 2, width: 1801 }
    const top = splitOpening(root, root.id, 'horizontal', 0.25)
    const [, lower] = getOpenings(top)
    const layout = splitOpening(top, lower.id, 'vertical')
    expect(validateDesign(layout)).toBeNull()
    const [first, second, third] = getOpenings(layout)
    expect(first).toMatchObject({ id: root.id, x: 0, y: 0, width: 1801, height: 300 })
    expect(second).toMatchObject({ id: lower.id, x: 0, y: 300, width: 901, height: 900 })
    expect(third).toMatchObject({ x: 901, y: 300, width: 900, height: 900 })
    expect(third.design).toMatchObject({ id: third.id, code: 'W01', quantity: 2, width: 900, height: 900 })
    expect(third.design.layout).toBeUndefined()
    const [, divider] = getDividers(layout)
    expect(divider).toMatchObject({ x: 0, y: 300, width: 1801, height: 900, axis: 'vertical', ratio: 0.5 })
    const resized = resizeDivider(layout, divider.id, 0.75)
    expect(getOpenings(resized).map(o => o.width)).toEqual([1801, 1351, 450])
    expect(getOpenings(resized).map(o => o.id)).toEqual([first.id, second.id, third.id])
  })

  it('scopes changes, clears incompatible mesh and keeps the first opening on merge', () => {
    const root = { ...makeDesign('W01'), mesh: true }
    const split = splitOpening(root, root.id, 'vertical')
    const changed = updateOpening(split, root.id, {
      system: 'fixed', glass: 'tinted', code: 'ignored', quantity: 12, finish: 'white', width: 1200,
    })
    const [first, second] = getOpenings(changed)
    expect(first.design).toMatchObject({ system: 'fixed', glass: 'tinted', mesh: false })
    expect(second.design).toMatchObject({ system: 'slider', glass: 'clear', mesh: true })
    expect(designLabel(changed)).toBe('2 openings')
    expect(designGlassSummary(changed)).toBe('6 mm tinted · 6 mm clear')
    const merged = mergeDivider(changed, getDividers(changed)[0].id)
    expect(merged.layout).toBeUndefined()
    expect(merged).toMatchObject({ ...root, system: 'fixed', glass: 'tinted', mesh: false })
    expect(getOpenings(split)[0].design.system).toBe('slider')
    expect(updateOpening(root, root.id, { system: 'door' }).mesh).toBe(false)
  })

  it('rekeys copies including nested dividers and does not share mutable profiles', () => {
    const original = makeDesign('W01')
    const split = splitOpening(original, original.id, 'vertical')
    const copy = cloneDesign(split, 'W02')
    const ids = (d: Design) => [...getOpenings(d), ...getDividers(d)].map(n => n.id)
    expect(new Set([...ids(copy), ...ids(split)]).size).toBe(6)
    expect(getOpenings(copy)[0].id).toBe(copy.id)
    expect(copy.code).toBe('W02')
    copy.profiles.left.top = 'heavy'
    expect(original.profiles.left.top).toBe('standard')
  })

  it('rejects duplicate IDs, invalid ratios, undersized modules and impossible glass', () => {
    const root = makeDesign('W01')
    const split = splitOpening(root, root.id, 'horizontal')
    const divider = getDividers(split)[0]
    for (const ratio of [0, 1, -0.1, 0.2, NaN]) {
      expect(validateDesign(resizeDivider(split, divider.id, ratio))).toBeTruthy()
    }
    expect(validateDesign({ ...root, width: 600, panelCount: 7 })).toMatch(/glass/i)
    expect(validateDesign({ ...root, panelCount: 8 })).toBeTruthy()
    expect(validateDesign({ ...root, height: 300 })).toBeTruthy()
    if (split.layout?.kind !== 'split') throw Error('Expected split')
    split.layout.second.id = split.layout.first.id
    expect(validateDesign(split)).toMatch(/ID/)
  })

  it('bounds layout depth and total openings when reading untrusted documents', () => {
    let layout = { ...makeDesign('W01', 'fixed'), width: 6000, height: 3500 }
    for (let i = 0; i < 4; i++) {
      for (const { id } of getOpenings(layout)) layout = splitOpening(layout, id, 'vertical')
    }
    expect(validateDesign(layout)).toBeNull()
    expect(validateDesign(splitOpening(layout, layout.id, 'horizontal'))).toMatch(/16 openings/)
    if (layout.layout?.kind !== 'split') throw Error('Expected split')
    layout.layout.first = layout.layout
    expect(designSchema.safeParse(layout).success).toBe(false)
  })
})

describe('Multi-panel and split takeoffs', () => {
  it('matches three hand-priced 600 × 1000 mm sashes with a full 1.8 m² screen', () => {
    const slider = { ...makeDesign('S01'), width: 1884, height: 1084, panelCount: 3, mesh: true }
    const { lines, total } = priceItem(slider, defaultRates)
    expect(panelBoxes(slider).map(box => box.sash.x)).toEqual([42, 642, 1242])
    expect(panelGeometry(slider, 'right').sash.x).toBe(1242)
    expect(lines.filter(l => l.rateId === 'pull')).toHaveLength(3)
    expect(lines.find(l => l.rateId === 'mesh')).toMatchObject({ quantity: 1.8, amount: 1305 })
    // Paise: outer frame, sashes, reinforcement, glass, seals, screws, handles, mesh, coating, assembly.
    const paise = 682640 + 600000 + 120000 + 538200 + 43200 + 19200 + 210000 + 130500 + 116520 + 200000
    expect(total).toBe(paise / 100)
    expect(priceItem(slider, { ...defaultRates, mesh: null })).toMatchObject({ missing: ['mesh'] })
  })

  it('prices each framed opening once per assembly, with identifiable sources', () => {
    const root = { ...makeDesign('W01'), width: 3600, quantity: 2 }
    const split = splitOpening(root, root.id, 'vertical')
    const mixed = updateOpening(split, getOpenings(split)[1].id, { system: 'fixed' })
    const { lines, total } = priceItem(mixed, defaultRates)
    expect(total).toBe(77269.66) // (₹23,800 + ₹14,834.83) × 2
    expect(lines.filter(l => l.rateId === 'clear').map(l => l.source))
      .toEqual(['A1 · Panel 1', 'A1 · Panel 2', 'A2 · Fixed pane'])
    expect(lines.filter(l => l.rateId === 'assembly').map(l => l.quantity)).toEqual([2, 2])
  })

  it('retains independent middle rails and derives all other panels from endpoint settings', () => {
    const root = { ...makeDesign('W01'), width: 3600 }
    const split = splitOpening(root, root.id, 'vertical')
    const changed = updateOpening(split, root.id, {
      panelCount: 4, middleProfiles: [{ ...root.profiles.left, top: 'heavy' }],
    })
    const saved = designSchema.parse(JSON.parse(JSON.stringify(changed)))
    const [first, second] = getOpenings(saved)
    expect(profileAt(first.design, 1).top).toBe('heavy')
    expect(profileAt(first.design, 2)).toEqual(root.profiles.left)
    expect(panelBoxes(first.design).map(box => box.glass.height)).toEqual([1036, 1024, 1036, 1036])
    expect(panelBoxes(second.design)).toHaveLength(2)
    expect(priceItem(saved, defaultRates).lines.filter(l => l.rateId === 'heavy'))
      .toMatchObject([{ source: 'A1 · Panel 2 · top', quantity: 0.429 }])
  })

  it('restores old drafts and defaults only the missing fields', () => {
    const item = { ...makeDesign('W01'), panelCount: undefined, mesh: undefined }
    const legacy = JSON.stringify({
      id: 'q1', number: 'QT-0001', title: 'Demo', customerId: 'a', date: '2026-12-18',
      rates: { ...defaultRates, frame: 0, clear: null, mesh: undefined }, items: [item],
    })
    const draft = quoteSchema.parse(JSON.parse(legacy))
    expect(draft.status).toBe('draft')
    expect(draft.items[0]).toMatchObject({ panelCount: 2, mesh: false })
    expect(draft.rates).toMatchObject({ frame: 0, clear: null, mesh: defaultRates.mesh })
    expect(quoteSchema.safeParse({ ...draft, status: 'other' }).success).toBe(false)
  })
})
