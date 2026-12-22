import Decimal from 'decimal.js'
import { csvCell, describePart, designLabel, getOpenings, priceItem, type Line, type Quote } from '@shared'
export { csvCell }

/** The engine has already scaled and rounded each line. Sum those amounts, never reprice the total length. */
export function combinedMaterials(quote: Quote): Line[] {
  const parts = new Map<
    string,
    { weight: Decimal; pieces: number; quantity: Decimal; amount: Decimal | null; codes: Set<string> }
  >()
  for (const item of quote.items) {
    for (const { rateId, quantity, amount, weight, pieces } of priceItem(item, quote.rates, quote.book).lines) {
      const part = parts.get(rateId) ?? {
        weight: new Decimal(0),
        pieces: 0,
        quantity: new Decimal(0),
        amount: new Decimal(0),
        codes: new Set<string>(),
      }
      part.codes.add(item.code)
      part.weight = part.weight.plus(weight ?? 0)
      part.pieces += pieces ?? 0
      part.quantity = part.quantity.plus(quantity)
      part.amount = amount === null || part.amount === null ? null : part.amount.plus(amount)
      parts.set(rateId, part)
    }
  }
  return [...parts.keys()].flatMap((rateId) => {
    const part = parts.get(rateId)
    if (!part) return []
    return [
      {
        rateId,
        weight: part.weight.toNumber() || undefined,
        pieces: part.pieces || undefined,
        quantity: part.quantity.toNumber(),
        amount: part.amount?.toNumber() ?? null,
        source: [...part.codes].join(', '),
        detail: '',
      },
    ]
  })
}

export function materialsCsv(quote: Quote) {
  const header = [
    'Demo quote',
    'Item code',
    'System',
    'Item count',
    'Width (mm)',
    'Height (mm)',
    'Category',
    'Part ID',
    'Material',
    'Source',
    'Cut or detail per item',
    'Total quantity',
    'Unit',
    'Rate (INR)',
    'Amount (INR)',
    'Status',
    'Part code',
    'Pieces',
    'Cut (mm)',
    'Weight (kg)',
  ]
  const rows = quote.items.flatMap((item) => {
    const openings = new Map(getOpenings(item).map((o) => [o.id, o.design]))
    return priceItem(item, quote.rates, quote.book).lines.map((line) => {
      const { rateId, source, detail, quantity, amount } = line
      const { category, name, unit, code } = describePart(quote.book, rateId)
      const module = line.openingId ? (openings.get(line.openingId) ?? item) : item
      return [
        quote.number,
        item.code,
        designLabel(module),
        item.quantity,
        module.width,
        module.height,
        category,
        rateId,
        name,
        source,
        detail,
        quantity,
        unit,
        quote.rates[rateId],
        amount,
        amount === null ? 'Missing rate' : 'Priced',
        code,
        line.pieces ?? null,
        line.length ?? null,
        line.weight ?? null,
      ]
    })
  })
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
