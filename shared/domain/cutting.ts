import Decimal from 'decimal.js'
import { formatCsv } from './csv'
import { fabrication } from './fabrication'
import { getOpenings } from './layout'
import { panelBoxes, profileAt, sides, type Design, type Finish } from './model'
import type { Quote } from './pricing'
import { describePart, partById, type StockPart } from './stock'

export type CuttingOptions = {
  defaultStockLength?: number
  kerf?: number
  barTrim?: number
  minReusableOffcut?: number
  remnants?: { partId: string; finish: string; length: number }[]
}

export type CutPiece = {
  itemCode: string
  openingId: string
  source: string
  length: number
}

export type OptimizedBar = {
  barNumber: number
  isRemnant: boolean
  stockLength: number
  usableLength: number
  cuts: CutPiece[]
  usedMm: number
  kerfMm: number
  wasteMm: number
  reusable: boolean
  utilizationPct: number
}

export type CuttingGroup = {
  key: string
  partId: string
  code: string
  name: string
  finish: Finish | 'mill'
  stockLength: number
  usableLength: number
  kerf: number
  totalCuts: number
  netLengthMm: number
  barsNeeded: number
  remnantBarsUsed: number
  totalStockMm: number
  wasteMm: number
  reusableOffcutMm: number
  scrapMm: number
  utilizationPct: number
  oversizedCuts: CutPiece[]
  bars: OptimizedBar[]
}

export type CuttingPlan = {
  options: Required<Omit<CuttingOptions, 'remnants'>>
  groups: CuttingGroup[]
  summary: {
    totalBars: number
    remnantBarsUsed: number
    totalCuts: number
    totalNetMm: number
    totalStockMm: number
    totalWasteMm: number
    reusableOffcutMm: number
    scrapMm: number
    utilizationPct: number
    oversizedCount: number
  }
}

type PackingBar = {
  isRemnant: boolean
  stockLength: number
  usableLength: number
  remaining: number
  usedNet: number
  kerfMm: number
  cuts: CutPiece[]
}

function packPieces(
  pieces: CutPiece[],
  stockLength: number,
  barTrim: number,
  kerf: number,
  remnantLengths: number[],
  strategy: 'ffd' | 'bfd',
): PackingBar[] {
  const usableFull = stockLength - barTrim
  const bars: PackingBar[] = remnantLengths
    .filter((len) => len > barTrim)
    .sort((a, b) => a - b)
    .map((len) => ({
      isRemnant: true,
      stockLength: len,
      usableLength: len - barTrim,
      remaining: len - barTrim,
      usedNet: 0,
      kerfMm: 0,
      cuts: [],
    }))

  const sorted = [...pieces].sort((a, b) => b.length - a.length || a.itemCode.localeCompare(b.itemCode))
  for (const cut of sorted) {
    let bestIdx = -1
    let bestLeftover = Infinity
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i]
      const cost = cut.length + (bar.cuts.length > 0 ? kerf : 0)
      if (cost <= bar.remaining + 1e-9) {
        const leftover = bar.remaining - cost
        if (strategy === 'ffd') {
          bestIdx = i
          break
        }
        if (leftover < bestLeftover) {
          bestLeftover = leftover
          bestIdx = i
        }
      }
    }
    if (bestIdx >= 0) {
      const bar = bars[bestIdx]
      const kerfUsed = bar.cuts.length > 0 ? kerf : 0
      bar.cuts.push(cut)
      bar.usedNet += cut.length
      bar.kerfMm += kerfUsed
      bar.remaining = Math.max(0, bar.remaining - cut.length - kerfUsed)
    } else {
      bars.push({
        isRemnant: false,
        stockLength,
        usableLength: usableFull,
        remaining: Math.max(0, usableFull - cut.length),
        usedNet: cut.length,
        kerfMm: 0,
        cuts: [cut],
      })
    }
  }
  return bars.filter((b) => b.cuts.length > 0)
}

function collectLegacyLinearCuts(
  item: Design,
): { part: StockPart; source: string; length: number; pieces: number; openingId: string; finish?: Finish }[] {
  const cuts: {
    part: StockPart
    source: string
    length: number
    pieces: number
    openingId: string
    finish?: Finish
  }[] = []
  const part = (id: string) => partById(undefined, id as never)
  for (const [idx, opening] of getOpenings(item).entries()) {
    const d = opening.design
    const prefix = item.layout ? `A${idx + 1} · ` : ''
    const framePart = part(d.system === 'door' ? 'doorFrame' : d.system === 'fixed' ? 'fixedFrame' : 'frame')
    for (const side of sides) {
      const len = side === 'top' || side === 'bottom' ? d.width : d.height
      cuts.push({
        part: framePart,
        source: `${prefix}Frame · ${side}`,
        length: len,
        pieces: 1,
        openingId: opening.id,
        finish: item.finish,
      })
    }
    if (d.system === 'fixed') continue
    for (const [pIdx, { sash }] of panelBoxes(d).entries()) {
      const rails = profileAt(d, pIdx)
      for (const side of sides) {
        const len = side === 'top' || side === 'bottom' ? sash.width : sash.height
        cuts.push({
          part: part(rails[side]),
          source: `${prefix}Panel ${pIdx + 1} · ${side}`,
          length: len,
          pieces: 1,
          openingId: opening.id,
          finish: item.finish,
        })
      }
    }
  }
  return cuts
}

export function optimizeCutting(quote: Quote, overrides: CuttingOptions = {}): CuttingPlan {
  const rules = quote.book?.definitions.rules
  const defaultStockLength = overrides.defaultStockLength ?? rules?.stockLength ?? 6000
  const kerf = overrides.kerf ?? rules?.kerf ?? 4
  const barTrim = overrides.barTrim ?? rules?.barTrim ?? 20
  const minReusableOffcut = overrides.minReusableOffcut ?? rules?.minOffcut ?? 400

  const buckets = new Map<
    string,
    {
      partId: string
      code: string
      name: string
      finish: Finish | 'mill'
      stockLength: number
      pieces: CutPiece[]
    }
  >()

  for (const item of quote.items) {
    const reqs = quote.book ? fabrication(item, quote.book) : collectLegacyLinearCuts(item)
    for (const req of reqs) {
      if (req.length === undefined || req.length <= 0) continue
      const pieceCount = (req.pieces ?? 1) * item.quantity
      const finishKey: Finish | 'mill' = req.finish ?? 'mill'
      const key = `${req.part.id}::${finishKey}`
      const meta = describePart(quote.book, req.part.id)
      const stockLength = req.part.stockLength ?? defaultStockLength
      const bucket = buckets.get(key) ?? {
        partId: req.part.id,
        code: meta.code,
        name: meta.name,
        finish: finishKey,
        stockLength,
        pieces: [],
      }
      for (let i = 0; i < pieceCount; i++) {
        bucket.pieces.push({
          itemCode: item.code,
          openingId: req.openingId,
          source: `${item.code} · ${req.source}`,
          length: new Decimal(req.length).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        })
      }
      buckets.set(key, bucket)
    }
  }

  const groups: CuttingGroup[] = []
  let totalBars = 0
  let totalRemnants = 0
  let totalCuts = 0
  let totalNet = new Decimal(0)
  let totalStock = new Decimal(0)
  let totalWaste = new Decimal(0)
  let totalReusable = new Decimal(0)
  let totalScrap = new Decimal(0)
  let oversizedCount = 0

  for (const [key, bucket] of buckets) {
    const usableLength = Math.max(1, bucket.stockLength - barTrim)
    const oversizedCuts = bucket.pieces.filter((p) => p.length > usableLength)
    const fitPieces = bucket.pieces.filter((p) => p.length <= usableLength)
    oversizedCount += oversizedCuts.length

    const matchingRemnants = (overrides.remnants ?? [])
      .filter((r) => r.partId === bucket.partId && r.finish === bucket.finish)
      .map((r) => r.length)

    const ffd = packPieces(fitPieces, bucket.stockLength, barTrim, kerf, matchingRemnants, 'ffd')
    const bfd = packPieces(fitPieces, bucket.stockLength, barTrim, kerf, matchingRemnants, 'bfd')

    const score = (bars: PackingBar[]) => {
      const fullCount = bars.filter((b) => !b.isRemnant).length
      const reusableSum = bars.reduce((s, b) => s + (b.remaining >= minReusableOffcut ? b.remaining : 0), 0)
      return fullCount * 1_000_000 - reusableSum
    }
    const chosen = score(bfd) < score(ffd) ? bfd : ffd

    const bars: OptimizedBar[] = chosen.map((b, idx) => {
      const wasteMm = new Decimal(b.stockLength).minus(b.usedNet).toDecimalPlaces(2).toNumber()
      const reusable = b.remaining >= minReusableOffcut
      const utilizationPct = new Decimal(b.usedNet).div(b.stockLength).times(100).toDecimalPlaces(2).toNumber()
      return {
        barNumber: idx + 1,
        isRemnant: b.isRemnant,
        stockLength: b.stockLength,
        usableLength: b.usableLength,
        cuts: b.cuts,
        usedMm: new Decimal(b.usedNet).toDecimalPlaces(2).toNumber(),
        kerfMm: b.kerfMm,
        wasteMm,
        reusable,
        utilizationPct,
      }
    })

    const netLen = Decimal.sum(0, ...fitPieces.map((p) => p.length))
    const stockLen = Decimal.sum(0, ...bars.map((b) => b.stockLength))
    const waste = stockLen.minus(netLen)
    const reusableOffcut = Decimal.sum(
      0,
      ...bars.map((b) =>
        b.reusable ? new Decimal(b.stockLength).minus(b.usedMm).minus(b.kerfMm).minus(barTrim) : 0,
      ),
    )
    const scrap = Decimal.max(0, waste.minus(reusableOffcut))
    const remnantBarsUsed = bars.filter((b) => b.isRemnant).length
    const utilizationPct = stockLen.isZero() ? 0 : netLen.div(stockLen).times(100).toDecimalPlaces(2).toNumber()

    groups.push({
      key,
      partId: bucket.partId,
      code: bucket.code,
      name: bucket.name,
      finish: bucket.finish,
      stockLength: bucket.stockLength,
      usableLength,
      kerf,
      totalCuts: bucket.pieces.length,
      netLengthMm: netLen.toDecimalPlaces(2).toNumber(),
      barsNeeded: bars.length - remnantBarsUsed,
      remnantBarsUsed,
      totalStockMm: stockLen.toDecimalPlaces(2).toNumber(),
      wasteMm: waste.toDecimalPlaces(2).toNumber(),
      reusableOffcutMm: reusableOffcut.toDecimalPlaces(2).toNumber(),
      scrapMm: scrap.toDecimalPlaces(2).toNumber(),
      utilizationPct,
      oversizedCuts,
      bars,
    })

    totalBars += bars.length - remnantBarsUsed
    totalRemnants += remnantBarsUsed
    totalCuts += bucket.pieces.length
    totalNet = totalNet.plus(netLen)
    totalStock = totalStock.plus(stockLen)
    totalWaste = totalWaste.plus(waste)
    totalReusable = totalReusable.plus(reusableOffcut)
    totalScrap = totalScrap.plus(scrap)
  }

  groups.sort((a, b) => a.code.localeCompare(b.code) || a.finish.localeCompare(b.finish))

  return {
    options: { defaultStockLength, kerf, barTrim, minReusableOffcut },
    groups,
    summary: {
      totalBars,
      remnantBarsUsed: totalRemnants,
      totalCuts,
      totalNetMm: totalNet.toDecimalPlaces(2).toNumber(),
      totalStockMm: totalStock.toDecimalPlaces(2).toNumber(),
      totalWasteMm: totalWaste.toDecimalPlaces(2).toNumber(),
      reusableOffcutMm: totalReusable.toDecimalPlaces(2).toNumber(),
      scrapMm: totalScrap.toDecimalPlaces(2).toNumber(),
      utilizationPct: totalStock.isZero() ? 0 : totalNet.div(totalStock).times(100).toDecimalPlaces(2).toNumber(),
      oversizedCount,
    },
  }
}

export function cuttingCsv(plan: CuttingPlan, quoteNumber: string): string {
  const header = [
    'Quote',
    'Part code',
    'Material',
    'Finish',
    'Bar #',
    'Source',
    'Stock mm',
    'Used mm',
    'Waste mm',
    'Utilization %',
    'Reusable offcut',
    'Cuts',
  ]
  const rows = plan.groups.flatMap((g) =>
    g.bars.map((b) => [
      quoteNumber,
      g.code,
      g.name,
      g.finish,
      b.barNumber,
      b.isRemnant ? 'Remnant' : 'New bar',
      b.stockLength,
      b.usedMm,
      b.wasteMm,
      b.utilizationPct,
      b.reusable ? 'Yes' : 'No',
      b.cuts.map((c) => `${c.itemCode}:${c.length}`).join(' + '),
    ]),
  )
  return formatCsv([header, ...rows])
}
