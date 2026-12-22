import Decimal from 'decimal.js'
import { z } from 'zod'
import { designSchema, type Design } from './model'
import { installationSchema, paperSchema } from './paper'
import {
  adjustmentsSchema,
  computedTotalsSchema,
  extrasSchema,
  priceItem,
  priceQuote,
  type Quote,
  type QuoteRevision,
} from './pricing'
import { bookSchema, ratesSchema } from './stock'

export function issueRevision(
  quote: Quote,
  actor: string,
  note = '',
  allowIncomplete = false,
  now = new Date().toISOString(),
): { quote: Quote; revision: QuoteRevision } {
  const computed = priceQuote(quote)
  if (computed.missing.length > 0 && !allowIncomplete) {
    throw new Error('Complete all missing rates or explicitly confirm a provisional revision.')
  }
  const existing = quote.revisions ?? []
  const nextNumber = existing.reduce((max, r) => Math.max(max, r.revision), 0) + 1
  const revisionId = crypto.randomUUID()
  const revision: QuoteRevision = {
    id: revisionId,
    revision: nextNumber,
    label: `R${nextNumber}`,
    createdAt: now,
    createdBy: actor,
    note: note.trim(),
    provisional: computed.missing.length > 0,
    snapshot: structuredClone({
      title: quote.title,
      customerId: quote.customerId,
      date: quote.date,
      items: quote.items,
      rates: quote.rates,
      adjustments: quote.adjustments,
      extras: quote.extras,
      book: quote.book,
      paper: quote.paper,
    }),
    computed: structuredClone(computed),
    approval: { state: 'pending' },
  }
  const updatedRevisions = existing.map((r) =>
    r.approval.state === 'pending'
      ? {
          ...r,
          approval: { ...r.approval, state: 'superseded' as const },
        }
      : r,
  )
  return {
    revision,
    quote: {
      ...quote,
      status: 'quoted',
      lockedRevisionId: revisionId,
      revisions: [...updatedRevisions, revision],
    },
  }
}

export function decideRevision(
  quote: Quote,
  revisionId: string,
  decision: 'approved' | 'rejected',
  actor: string,
  decisionNote = '',
  customerReference = '',
  now = new Date().toISOString(),
): Quote {
  const revisions = quote.revisions ?? []
  const target = revisions.find((r) => r.id === revisionId)
  if (!target) throw new Error('Revision not found.')
  if (target.approval.state === 'superseded') throw new Error('Superseded revisions cannot be decided.')
  const updatedRevisions = revisions.map((r) =>
    r.id === revisionId
      ? {
          ...r,
          approval: {
            state: decision,
            decidedAt: now,
            decidedBy: actor,
            decisionNote: decisionNote.trim() || undefined,
            customerReference: customerReference.trim() || undefined,
          },
        }
      : r,
  )
  return {
    ...quote,
    status: decision === 'approved' ? 'won' : quote.status === 'won' ? 'quoted' : quote.status,
    revisions: updatedRevisions,
  }
}

export function unlockNewDraftRevision(quote: Quote): Quote {
  return {
    ...quote,
    status: 'draft',
    lockedRevisionId: undefined,
  }
}

export function quoteFromRevision(quote: Quote, revision: QuoteRevision): Quote {
  return {
    ...quote,
    title: revision.snapshot.title,
    customerId: revision.snapshot.customerId,
    date: revision.snapshot.date,
    items: structuredClone(revision.snapshot.items),
    rates: structuredClone(revision.snapshot.rates),
    adjustments: structuredClone(revision.snapshot.adjustments),
    extras: structuredClone(revision.snapshot.extras),
    book: structuredClone(revision.snapshot.book),
    paper: structuredClone(revision.snapshot.paper),
  }
}

export type RevisionDiffEntry = {
  code: string
  change: 'added' | 'removed' | 'changed' | 'unchanged'
  detail: string
  beforeCost: number | null
  afterCost: number | null
}

export function diffRevisions(prev: QuoteRevision, next: QuoteRevision) {
  const beforeMap = new Map<string, Design>(prev.snapshot.items.map((i) => [i.code, i]))
  const afterMap = new Map<string, Design>(next.snapshot.items.map((i) => [i.code, i]))
  const codes = [...new Set([...beforeMap.keys(), ...afterMap.keys()])]
  const entries: RevisionDiffEntry[] = []

  for (const code of codes) {
    const a = beforeMap.get(code)
    const b = afterMap.get(code)
    const aCost = a ? priceItem(a, prev.snapshot.rates, prev.snapshot.book).total : null
    const bCost = b ? priceItem(b, next.snapshot.rates, next.snapshot.book).total : null
    if (!a && b) {
      entries.push({
        code,
        change: 'added',
        detail: `${b.width}×${b.height} mm · Qty ${b.quantity}`,
        beforeCost: null,
        afterCost: bCost,
      })
    } else if (a && !b) {
      entries.push({
        code,
        change: 'removed',
        detail: `${a.width}×${a.height} mm · Qty ${a.quantity}`,
        beforeCost: aCost,
        afterCost: null,
      })
    } else if (a && b) {
      const notes: string[] = []
      if (a.width !== b.width || a.height !== b.height)
        notes.push(`${a.width}×${a.height} → ${b.width}×${b.height} mm`)
      if (a.quantity !== b.quantity) notes.push(`Qty ${a.quantity} → ${b.quantity}`)
      if (a.system !== b.system) notes.push(`${a.system} → ${b.system}`)
      if (a.glass !== b.glass) notes.push(`Glass ${a.glass} → ${b.glass}`)
      if (a.finish !== b.finish) notes.push(`Finish ${a.finish} → ${b.finish}`)
      if (aCost !== bCost && notes.length === 0) notes.push('Rates or components updated')
      entries.push({
        code,
        change: notes.length ? 'changed' : 'unchanged',
        detail: notes.length ? notes.join(' · ') : 'No change',
        beforeCost: aCost,
        afterCost: bCost,
      })
    }
  }
  const totalDelta = new Decimal(next.computed.total).minus(prev.computed.total).toDecimalPlaces(2).toNumber()
  return { entries, totalDelta }
}

export const orderStatuses = [
  'confirmed',
  'in_production',
  'ready',
  'dispatched',
  'installed',
  'completed',
  'cancelled',
] as const
export type OrderStatus = (typeof orderStatuses)[number]

export const orderStatusNames: Record<OrderStatus, string> = {
  confirmed: 'Confirmed',
  in_production: 'In production',
  ready: 'Ready',
  dispatched: 'Dispatched',
  installed: 'Installed',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const productionStages = ['cutting', 'machining', 'glazing', 'qc'] as const
export type ProductionStage = (typeof productionStages)[number]

export const productionStageNames: Record<ProductionStage, string> = {
  cutting: 'Cut',
  machining: 'Assemble',
  glazing: 'Glaze',
  qc: 'QC',
}

export const paymentSchema = z.object({
  id: z.string().min(1),
  date: z.iso.date(),
  amount: z.number().positive(),
  method: z.enum(['bank', 'cash', 'upi', 'card', 'cheque']),
  reference: z.string().max(80).default(''),
  note: z.string().max(200).default(''),
})
export type Payment = z.infer<typeof paymentSchema>

export const orderItemProgressSchema = z.object({
  cutting: z.boolean().default(false),
  machining: z.boolean().default(false),
  glazing: z.boolean().default(false),
  qc: z.boolean().default(false),
})

export const orderSchema = z.object({
  id: z.string().min(1),
  orderNumber: z.string().min(1),
  quoteId: z.string().min(1),
  revisionId: z.string().optional(),
  revisionLabel: z.string().default('Current'),
  customerId: z.string().min(1),
  title: z.string().trim().min(1),
  status: z.enum(orderStatuses).default('confirmed'),
  createdAt: z.string().min(1),
  dueDate: z.string().optional(),
  poNumber: z.string().max(80).default(''),
  notes: z.string().max(600).default(''),
  version: z.number().int().positive().default(1),
  snapshot: z.object({
    items: z.array(designSchema).min(1),
    rates: ratesSchema,
    adjustments: adjustmentsSchema,
    extras: extrasSchema.optional(),
    book: bookSchema.optional(),
    paper: paperSchema.optional(),
  }),
  computed: computedTotalsSchema,
  production: z.record(z.string(), orderItemProgressSchema).default({}),
  installation: installationSchema.optional(),
  payments: z.array(paymentSchema).default([]),
})
export type Order = z.infer<typeof orderSchema>

export function createOrderFromQuote(
  quote: Quote,
  orderNumber: string,
  options: {
    revisionId?: string
    dueDate?: string
    poNumber?: string
    notes?: string
    now?: string
  } = {},
): Order {
  const revision = options.revisionId
    ? quote.revisions?.find((r) => r.id === options.revisionId)
    : (quote.revisions?.find((r) => r.id === quote.lockedRevisionId) ??
      [...(quote.revisions ?? [])].reverse().find((r) => r.approval.state === 'approved'))
  const sourceSnapshot = revision
    ? revision.snapshot
    : {
        items: quote.items,
        rates: quote.rates,
        adjustments: quote.adjustments,
        extras: quote.extras,
        book: quote.book,
        paper: quote.paper,
      }
  const computed = revision ? revision.computed : priceQuote(quote)
  const production: Order['production'] = {}
  for (const item of sourceSnapshot.items) {
    production[item.id] = { cutting: false, machining: false, glazing: false, qc: false }
  }
  return orderSchema.parse({
    id: crypto.randomUUID(),
    orderNumber,
    quoteId: quote.id,
    revisionId: revision?.id,
    revisionLabel: revision?.label ?? 'Direct',
    customerId: quote.customerId,
    title: revision?.snapshot.title ?? quote.title,
    status: 'confirmed',
    createdAt: options.now ?? new Date().toISOString(),
    dueDate: options.dueDate || undefined,
    poNumber: options.poNumber?.trim() || '',
    notes: options.notes?.trim() || '',
    version: 1,
    snapshot: structuredClone({
      items: sourceSnapshot.items,
      rates: sourceSnapshot.rates,
      adjustments: sourceSnapshot.adjustments,
      extras: sourceSnapshot.extras,
      book: sourceSnapshot.book,
      paper: sourceSnapshot.paper,
    }),
    computed: structuredClone(computed),
    production,
    installation: structuredClone(quote.installation),
    payments: [],
  })
}

export function orderBalance(order: Order) {
  const total = new Decimal(order.computed.total)
  const paid = Decimal.sum(0, ...order.payments.map((p) => p.amount)).toDecimalPlaces(2)
  const balance = Decimal.max(0, total.minus(paid)).toDecimalPlaces(2)
  return {
    total: total.toNumber(),
    paid: paid.toNumber(),
    balance: balance.toNumber(),
  }
}

export function quoteFromOrder(order: Order): Quote {
  return {
    id: order.quoteId,
    number: order.orderNumber,
    title: order.title,
    customerId: order.customerId,
    date: order.createdAt.slice(0, 10),
    status: 'won',
    items: order.snapshot.items,
    rates: order.snapshot.rates,
    adjustments: order.snapshot.adjustments,
    extras: order.snapshot.extras,
    book: order.snapshot.book,
    paper: order.snapshot.paper,
    installation: order.installation,
  }
}
