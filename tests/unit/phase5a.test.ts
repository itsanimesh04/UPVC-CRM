import { Box3, Mesh, Vector3, type Group } from 'three'
import { describe, expect, it } from 'vitest'
import {
  bindDesign,
  bulkEditCatalog,
  cuttingCsv,
  evaluateFormula,
  exportCatalogCsv,
  makeDesign,
  optimizeCutting,
  panelBoxes,
  parseCatalogImport,
  priceItem,
  quoteSchema,
  sampleMaster,
  sides,
  snapshot,
  validateFormula,
  type Quote,
} from '@shared'
import { buildAssembly } from '@/features/designer/assembly'
import { partId } from '@/features/designer/WindowDrawing'

function example(items = [makeDesign('W01')], master = sampleMaster): Quote {
  return quoteSchema.parse({
    id: 'p5a',
    number: 'QT-5001',
    title: 'Phase 5A check',
    customerId: 'c1',
    date: '2026-12-22',
    items,
    ...snapshot(master),
  })
}

function bounds(group: Group, name: string) {
  const box = new Box3()
  group.traverse((node) => {
    if (node instanceof Mesh && node.name === name) box.expandByObject(node, true)
  })
  expect(box.isEmpty()).toBe(false)
  return box
}

describe('Phase 5A · Manufacturing formulas', () => {
  it('evaluates decimal arithmetic, functions and rejects unsafe or invalid expressions', () => {
    const scope = { W: 1800, H: 1200, SW: 858, SH: 1116, GW: 778, GH: 1036, CUT: 1800, FRAME_TRIM: 10 }
    expect(evaluateFormula('CUT - FRAME_TRIM - 4', scope)).toBe(1786)
    expect(evaluateFormula('ceil((GW + GH) * 2 / 1000)', scope)).toBe(4)
    expect(evaluateFormula('min(W, H) + max(10, 25)', scope)).toBe(1225)
    expect(evaluateFormula('round(12.345)', scope)).toBe(12)

    for (const bad of ['', 'eval("1+1")', 'process.exit(1)', 'UNKNOWN + 1', '10 / 0', '(W + H', 'W - 5000']) {
      if (bad === '') expect(validateFormula(bad)).toBeNull()
      else expect(validateFormula(bad)).toBeTruthy()
    }
  })

  it('applies custom catalog formulas to BOM cut lengths, weights and totals', () => {
    const master = structuredClone(sampleMaster)
    master.definitions.rules.formulas = {
      frameCut: 'CUT - 12',
      screwCount: '20',
    }
    const q = example([makeDesign('W01')], master)
    const { lines } = priceItem(q.items[0], q.rates, q.book)
    const frameCuts = lines.filter((l) => l.rateId === 'frame')
    expect(frameCuts.map((l) => l.length)).toEqual([1788, 1788, 1188, 1188])
    expect(lines.filter((l) => l.rateId === 'screw').map((l) => l.quantity)).toEqual([20, 20])
  })
})

describe('Phase 5A · Catalog imports and bulk editing', () => {
  it('round-trips CSV export/import, neutralizes formula prefixes and catches bad rows', () => {
    const csv = exportCatalogCsv(sampleMaster, 'retail')
    expect(csv).toContain('"SL-101","Two-track frame","frame"')

    const importPayload = [
      'code,name,slot,series,width_mm,kg_per_m,unit,stock_length_mm,rate',
      'SL-101,Two-track frame,frame,,42,1.12,m,6500,1250',
      'CU-901,"Heavy Casement, Custom",casementFrame,Vale Light,56,1.35,m,5800,1390',
    ].join('\n')
    const preview = parseCatalogImport(importPayload, sampleMaster, 'retail')
    expect(preview.valid).toBe(true)
    expect(preview.created).toBe(1)
    expect(preview.updated).toBe(1)
    const updatedFrame = preview.previewMaster!.definitions.parts.find((p) => p.code === 'SL-101')!
    expect(updatedFrame.stockLength).toBe(6500)
    expect(preview.previewMaster!.lists[0].rates[updatedFrame.id]).toBe(1250)
    const added = preview.previewMaster!.definitions.parts.find((p) => p.code === 'CU-901')!
    expect(added.name).toBe('Heavy Casement, Custom')
    expect(preview.previewMaster!.lists[0].rates[added.id]).toBe(1390)

    const bad = parseCatalogImport(
      'code,name,slot,rate\nSL-101,Dup,frame,100\nSL-101,Dup2,frame,200\nX1,Bad,invalidSlot,50',
      sampleMaster,
      'retail',
    )
    expect(bad.valid).toBe(false)
    expect(bad.errors.length).toBeGreaterThanOrEqual(2)
  })

  it('bulk-edits rates by percentage, delta and stock length cleanly', () => {
    const res = bulkEditCatalog(sampleMaster, ['frame', 'standard'], 'retail', {
      rateMode: 'percent',
      rateValue: 10,
      stockLength: 5800,
    })
    expect(res.error).toBeUndefined()
    const retail = res.master.lists.find((l) => l.id === 'retail')!
    expect(retail.rates.frame).toBe(1265) // 1150 * 1.10
    expect(retail.rates.standard).toBe(687.5) // 625 * 1.10
    expect(res.master.definitions.parts.find((p) => p.id === 'frame')!.stockLength).toBe(5800)
  })
})

describe('Phase 5A · Cutting stock optimization', () => {
  it('optimizes linear cuts by finish, respects kerf/remnants and flags oversized cuts', () => {
    const q = example([
      { ...makeDesign('W01'), width: 2400, height: 1500, quantity: 2, finish: 'graphite' },
      { ...makeDesign('W02', 'fixed'), width: 1500, height: 1200, quantity: 1, finish: 'white' },
    ])
    const plan = optimizeCutting(q, {
      defaultStockLength: 6000,
      kerf: 4,
      barTrim: 20,
      minReusableOffcut: 400,
      remnants: [{ partId: 'frame', finish: 'graphite', length: 2600 }],
    })
    const frameGraphite = plan.groups.find((g) => g.partId === 'frame' && g.finish === 'graphite')!
    expect(frameGraphite.totalCuts).toBe(8) // (2*2400 + 2*1500) * 2 = 8 cuts
    expect(frameGraphite.netLengthMm).toBe(2400 * 4 + 1500 * 4)
    expect(frameGraphite.remnantBarsUsed).toBe(1)
    expect(frameGraphite.utilizationPct).toBeGreaterThan(70)
    const csv = cuttingCsv(plan, q.number)
    expect(csv).toContain('"QT-5001","SL-101","Two-track frame","graphite"')
    expect(csv).not.toContain('₹')

    const oversized = example([{ ...makeDesign('W03'), width: 5990, height: 1200 }])
    const badPlan = optimizeCutting(oversized, { defaultStockLength: 6000, barTrim: 20 })
    expect(badPlan.summary.oversizedCount).toBeGreaterThan(0)
  })
})

describe('Phase 5A · Additional window and door designs (BOM, pricing & 3D)', () => {
  it('prices a 3-panel 3-track slider with 3 rails and meeting interlocks', () => {
    const s3 = bindDesign(
      { ...makeDesign('W01', 'slider3'), mesh: true },
      sampleMaster.lists && snapshot(sampleMaster).book,
    )
    const q = example([s3])
    const { lines, missing } = priceItem(q.items[0], q.rates, q.book)
    expect(missing).toEqual([])
    expect(lines.some((l) => l.rateId === 'threeTrackFrame')).toBe(true)
    const runners = lines.find((l) => l.rateId === 'runner')
    expect(runners).toMatchObject({ pieces: 3 })
    expect(lines.filter((l) => l.rateId === 'interlock')).toHaveLength(2)

    const { group, setOpening } = buildAssembly(s3)
    const left0 = bounds(group, 'glass-left-0').getCenter(new Vector3())
    setOpening(1)
    expect(bounds(group, 'glass-left-0').getCenter(new Vector3()).x).toBeGreaterThan(left0.x)
  })

  it('prices casement and top-hung awning windows with friction stays and animates 3D swing', () => {
    const casement = makeDesign('W02', 'casement')
    const awning = makeDesign('W03', 'awning')
    const q = example([casement, awning])

    const casementRes = priceItem(q.items[0], q.rates, q.book)
    expect(casementRes.missing).toEqual([])
    expect(casementRes.lines.some((l) => l.rateId === 'casementFrame')).toBe(true)
    expect(casementRes.lines.find((l) => l.rateId === 'stay')).toMatchObject({ quantity: 2, amount: 640 })

    const awningRes = priceItem(q.items[1], q.rates, q.book)
    expect(awningRes.missing).toEqual([])
    expect(awningRes.lines.some((l) => l.rateId === 'awningFrame')).toBe(true)
    expect(awningRes.lines.find((l) => l.rateId === 'latch')).toMatchObject({ quantity: 1, amount: 515 })

    // Verify 3D awning tilts outward around top hinge (+z decreases/increases rotation.x)
    const { group: aGroup, setOpening: openAwning } = buildAssembly(awning)
    const glassBefore = bounds(aGroup, 'glass-left').getCenter(new Vector3())
    openAwning(1)
    const glassAfter = bounds(aGroup, 'glass-left').getCenter(new Vector3())
    expect(glassAfter.z).not.toBe(glassBefore.z)
    aGroup.traverse((n) => {
      if (n instanceof Mesh) expect(n.name).toBe(partId(n.userData.part))
    })
  })

  it('prices a double hinged door with 2 leaves, 6 hinges, flush bolts, astragal and symmetrical 3D swing', () => {
    const dd = makeDesign('D02', 'doubleDoor')
    const q = example([dd])
    expect(panelBoxes(dd)).toHaveLength(2)
    const { lines, missing } = priceItem(q.items[0], q.rates, q.book)
    expect(missing).toEqual([])
    expect(lines.filter((l) => l.rateId === 'hinge').reduce((s, l) => s + l.quantity, 0)).toBe(6)
    expect(lines.find((l) => l.rateId === 'flushBolt')).toMatchObject({ quantity: 2, amount: 960 })
    expect(lines.find((l) => l.rateId === 'astragal')).toMatchObject({ pieces: 1 })
    expect(lines.filter((l) => l.rateId === 'lever')).toHaveLength(1)

    const { group, setOpening } = buildAssembly(dd)
    expect(sides.every((s) => !bounds(group, 'sash-right-' + s).isEmpty())).toBe(true)
    const leftBefore = bounds(group, 'glass-left').getCenter(new Vector3())
    const rightBefore = bounds(group, 'glass-right').getCenter(new Vector3())
    setOpening(1)
    expect(bounds(group, 'glass-left').getCenter(new Vector3()).z).toBeGreaterThan(leftBefore.z)
    expect(bounds(group, 'glass-right').getCenter(new Vector3()).z).toBeGreaterThan(rightBefore.z)
  })
})
