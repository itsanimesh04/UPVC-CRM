import Decimal from 'decimal.js'
import {
  apportion,
  customerLines,
  cuttingCsv,
  defaultExtras,
  describePart,
  formatCurrency,
  getOpenings,
  optimizeCutting,
  panelBoxes,
  priceItem,
  priceQuote,
  samplePaper,
  stockFor,
  glassNames,
  type Currency,
  type CuttingOptions,
  type Design,
  type Quote,
  type Paper,
} from '@shared'
import { combinedMaterials, csvCell, materialsCsv } from '../pricing/materials'

export const reports = [
  'Quotation',
  'Elevations',
  'Cost analysis',
  'Purchase list',
  'Production',
  'Cutting plan',
  'Installation',
  'Labels & QR',
] as const
export type Report = (typeof reports)[number]
export const tasks = { survey: 'Verify sizes', fit: 'Fix frame', seal: 'Seal & test', handover: 'Sign off' }
export const unitCount = (items: Design[]) => items.reduce((n, i) => n + i.quantity, 0)
export const sizeOf = (item: Design) =>
  JSON.stringify([
    item.width,
    item.height,
    item.quantity,
    item.location,
    item.floor,
    item.system,
    item.finish,
    item.panelCount,
    item.hinge,
    item.glass,
    item.layout,
  ])
export const mm = (n: number) => new Decimal(n).toDecimalPlaces(3).toString()
export const dims = (w: number, h: number) => mm(w) + ' × ' + mm(h) + ' mm'
export const area = (items: Design[], unit: Paper['areaUnit']) =>
  Decimal.sum(0, ...items.map((i) => i.width * i.height * i.quantity))
    .div(unit === 'm²' ? 1_000_000 : new Decimal('304.8').pow(2))
    .toFixed(2) +
  ' ' +
  unit
export function dateLabel(date: string, days = 0) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(d)
}
export const amountLabel = (value: number | null, currency: Currency = 'INR') =>
  value === null ? 'Missing' : formatCurrency(value, currency)

// A filtered report is an extract from the original quote, never a new price calculation.
// Allocate job-wide fees once and preserve the selling amounts even after filtering.
export function reportScope(source: Quote, selected: Set<string>) {
  const keep = source.items.map((item) => selected.has(item.id))
  const choose = <T>(parts: T[]) => parts.filter((_, i) => keep[i])
  const sum = (values: number[]) => Decimal.sum(0, ...choose(values))
  const quote = { ...source, items: choose(source.items) }
  const paper = quote.paper ?? samplePaper
  const full = priceQuote(source)
  const extras = quote.extras ?? defaultExtras
  const blocks = source.items.map((item) => ({ item, ...priceItem(item, source.rates, source.book) }))
  const weights = blocks.map((b) => b.total)
  const materials = blocks.map((b) =>
    Decimal.sum(
      0,
      ...b.lines.map((l) =>
        describePart(source.book, l.rateId).category === 'Fabrication' ? 0 : (l.amount ?? 0),
      ),
    ).toNumber(),
  )
  const costShare = (amount: number) => sum(apportion(amount, weights)).toNumber()
  const fees = {
    labor: costShare(extras.labor),
    installation: costShare(extras.installation),
    transport: costShare(extras.transport),
  }
  const waste = sum(apportion(full.waste, materials))
  const subtotal = sum(weights)
  const cost = subtotal.plus(waste).plus(fees.labor).plus(fees.transport).plus(fees.installation)
  const lines = customerLines(source)
  const retail = lines.map((line) => line.amount)
  const discounts = apportion(full.discount, retail)
  const balances = retail.map((n, i) => new Decimal(n).minus(discounts[i]).toNumber())
  const tax = sum(apportion(full.tax, balances))
  const net = sum(balances),
    selling = sum(retail)
  const profit = net.minus(cost)
  const amounts = {
    ...full,
    materials: sum(materials).toNumber(),
    fabrication: subtotal.minus(sum(materials)).toNumber(),
    cost: cost.toNumber(),
    waste: waste.toNumber(),
    subtotal: subtotal.toNumber(),
    selling: selling.toNumber(),
    markup: selling.minus(cost).toNumber(),
    discount: sum(discounts).toNumber(),
    net: net.toNumber(),
    tax: tax.toNumber(),
    profit: full.missing.length ? null : profit.toNumber(),
    margin: full.missing.length || net.isZero() ? null : profit.div(net).times(100).toDecimalPlaces(2).toNumber(),
    total: net.plus(tax).toNumber(),
  }
  return {
    quote,
    paper,
    amounts,
    fees,
    prices: choose(lines),
    blocks: choose(blocks),
    partial: quote.items.length !== source.items.length,
  }
}
export type Scope = ReturnType<typeof reportScope>

export function purchasing(quote: Quote) {
  return combinedMaterials(quote)
    .map((line) => ({ ...line, part: describePart(quote.book, line.rateId) }))
    .filter((line) => line.part.category !== 'Fabrication')
    .sort((a, b) => a.part.category.localeCompare(b.part.category) || a.part.code.localeCompare(b.part.code))
}

export function glassList(item: Design, quote: Quote) {
  return getOpenings(item).flatMap(({ design: d }, index) =>
    panelBoxes(d).map(({ glass }, panel) => ({
      name: quote.book ? stockFor(quote.book, d, d.glass, 'glass').name : glassNames[d.glass],
      ref: 'A' + (index + 1) + ' · P' + (panel + 1),
      size: dims(glass.width, glass.height),
      qty: item.quantity,
    })),
  )
}
export function labelUnits(quote: Quote, start: number, limit: number) {
  const rows: { item: Design; serial: number; ref: string; payload: string }[] = []
  let cursor = 0
  for (const item of quote.items) {
    const prefix = quote.paper?.prefix ?? samplePaper.prefix
    for (let i = Math.max(0, start - cursor); i < item.quantity && rows.length < limit; i++) {
      const ref = [prefix, quote.number, item.code, i + 1].join('-')
      rows.push({
        item,
        serial: i + 1,
        ref,
        payload: JSON.stringify({ ref, item: item.id, mm: [item.width, item.height] }),
      })
    }
    cursor += item.quantity
    if (rows.length === limit) break
  }
  return rows
}

type Cell = string | number | null
function csv(rows: Cell[][]) {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
export function reportCsv(report: Report, scope: Scope, cuttingOptions?: CuttingOptions) {
  const { quote, blocks, prices, amounts, fees } = scope
  if (report === 'Purchase list')
    return csv([
      [
        'Demo quote',
        'Source',
        'Code',
        'Part',
        'Group',
        'Pieces',
        'Weight kg',
        'Quantity',
        'Unit',
        'Rate INR',
        'Amount INR',
        'Status',
      ],
      ...purchasing(quote).map((l) => [
        quote.number,
        l.source,
        l.part.code,
        l.part.name,
        l.part.category,
        l.pieces ?? null,
        l.weight ?? null,
        l.quantity,
        l.part.unit,
        quote.rates[l.rateId],
        l.amount,
        l.amount === null ? 'Missing' : 'Priced',
      ]),
    ])
  if (report === 'Cost analysis')
    return csv([
      ['Demo quote', 'Item', 'Quantity', 'Item cost INR', 'Selling amount INR', 'Status'],
      ...blocks.map((b, i) => [
        quote.number,
        b.item.code,
        b.item.quantity,
        b.total,
        prices[i].amount,
        amounts.missing.length ? 'Incomplete' : 'Priced',
      ]),
      [],
      ['Job totals', 'INR'],
      ...Object.entries({
        materials: amounts.materials,
        finishAndAssembly: amounts.fabrication,
        waste: amounts.waste,
        ...fees,
        cost: amounts.cost,
        selling: amounts.selling,
        discount: amounts.discount,
        net: amounts.net,
        tax: amounts.tax,
        total: amounts.total,
        profit: amounts.profit,
        marginPercent: amounts.margin,
      }),
    ])
  if (report === 'Production') {
    // Exclude internal costs from shop documents.
    return csv([
      [
        'Demo quote',
        'Item',
        'Location',
        'Finish',
        'Part code',
        'Material',
        'Source',
        'Detail per unit',
        'Cut mm',
        'Pieces',
        'Weight kg',
        'Quantity',
        'Unit',
      ],
      ...blocks.flatMap(({ item, lines }) =>
        lines.map((line) => {
          const p = describePart(quote.book, line.rateId)
          return [
            quote.number,
            item.code,
            item.location,
            item.finish,
            p.code,
            p.name,
            line.source,
            line.detail,
            line.length ?? null,
            line.pieces ?? null,
            line.weight ?? null,
            line.quantity,
            p.unit,
          ]
        }),
      ),
    ])
  }
  if (report === 'Cutting plan') {
    return cuttingCsv(optimizeCutting(quote, cuttingOptions), quote.number)
  }
  return materialsCsv(quote)
}
