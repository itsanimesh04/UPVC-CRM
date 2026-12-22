import Decimal from 'decimal.js'
import { z } from 'zod'
import { paperSchema, installationSchema } from './paper'
export * from './paper'
import { getOpenings } from './layout'
import {
  designSchema,
  doorHingeCount,
  frameWidth,
  isDoorSystem,
  isSliderSystem,
  panelBoxes,
  profileAt,
  profiles,
  reinforcementKgPerM,
  sides,
  systemFrameSlot,
  type Design,
} from './model'

import { bindDesign, fabrication, type Requirement } from './fabrication'
export * from './fabrication'
import {
  bookSchema,
  decimalField,
  ratesSchema,
  rateIds,
  rateGroups,
  describePart,
  type Book,
  type Rates,
  type RateId,
} from './stock'
export * from './stock'
export const adjustmentsSchema = z.object({
  markup: decimalField(100),
  discount: decimalField(100),
  tax: decimalField(100),
})
export type Adjustments = z.infer<typeof adjustmentsSchema>
export const defaultAdjustments: Adjustments = { markup: 0, discount: 0, tax: 0 }

// TODO: confirm customer creation fields, project-to-quote relationships, status transitions and role permissions.
export const quoteStatuses = ['draft', 'quoted', 'won', 'lost'] as const
export type QuoteStatus = (typeof quoteStatuses)[number]
export const approvalStates = ['pending', 'approved', 'rejected', 'superseded'] as const
export type ApprovalState = (typeof approvalStates)[number]

export const extrasSchema = z.object({
  waste: decimalField(100),
  labor: decimalField(10_000_000),
  transport: decimalField(10_000_000),
  installation: decimalField(10_000_000),
  target: decimalField(95).nullable(),
})
export type Extras = z.infer<typeof extrasSchema>
export const defaultExtras: Extras = { waste: 0, labor: 0, transport: 0, installation: 0, target: null }

export const computedTotalsSchema = z.object({
  materials: z.number(),
  fabrication: z.number(),
  waste: z.number(),
  cost: z.number(),
  selling: z.number(),
  net: z.number(),
  profit: z.number().nullable(),
  margin: z.number().nullable(),
  subtotal: z.number(),
  markup: z.number(),
  discount: z.number(),
  tax: z.number(),
  total: z.number(),
  missing: z.array(z.string()),
})
export type ComputedTotals = z.infer<typeof computedTotalsSchema>

export const revisionApprovalSchema = z.object({
  state: z.enum(approvalStates),
  decidedAt: z.string().optional(),
  decidedBy: z.string().optional(),
  decisionNote: z.string().max(400).optional(),
  customerReference: z.string().max(120).optional(),
})

export const quoteRevisionSchema = z.object({
  id: z.string().min(1),
  revision: z.number().int().positive(),
  label: z.string().min(1),
  createdAt: z.string().min(1),
  createdBy: z.string().min(1),
  note: z.string().max(400).default(''),
  provisional: z.boolean().default(false),
  snapshot: z.object({
    title: z.string().min(1),
    customerId: z.string().min(1),
    date: z.iso.date(),
    items: z.array(designSchema),
    rates: ratesSchema,
    adjustments: adjustmentsSchema,
    extras: extrasSchema.optional(),
    book: bookSchema.optional(),
    paper: paperSchema.optional(),
  }),
  computed: computedTotalsSchema,
  approval: revisionApprovalSchema,
})
export type QuoteRevision = z.infer<typeof quoteRevisionSchema>

export const quoteSchema = z
  .object({
    book: bookSchema.optional(),
    paper: paperSchema.optional(),
    installation: installationSchema.optional(),
    extras: extrasSchema.optional(),
    version: z.number().int().positive().optional(),
    revisions: z.array(quoteRevisionSchema).optional(),
    lockedRevisionId: z.string().optional(),
    id: z.string().min(1),
    number: z.string().min(1),
    title: z.string().trim().min(1, 'Enter a quote title.'),
    customerId: z.string().min(1),
    date: z.iso.date(),
    status: z.enum(quoteStatuses).default('draft'),
    items: z.array(designSchema).refine((items) => new Set(items.map((item) => item.id)).size === items.length),
    rates: ratesSchema,
    adjustments: adjustmentsSchema.default(defaultAdjustments),
  })
  .transform((q) => (q.book ? { ...q, items: q.items.map((item) => bindDesign(item, q.book)) } : q))
  .superRefine((q, ctx) => {
    if (q.book && q.items.some((i) => !designSchema.safeParse(i).success))
      ctx.addIssue({ code: 'custom', message: 'Catalog profiles leave no glass clearance.' })
    if (q.book && q.book.definitions.parts.some((p) => !Object.hasOwn(q.rates, p.id)))
      ctx.addIssue({ code: 'custom', message: 'Incomplete price list.' })
  })
export type Quote = z.infer<typeof quoteSchema>

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const wholeInr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})
export const money = (n: number) => (Number.isInteger(n) ? wholeInr : inr).format(n)

export type Line = {
  rateId: string
  weight?: number
  length?: number
  pieces?: number
  openingId?: string
  source: string
  detail: string
  quantity: number
  amount: number | null
}

export function groupMaterials(lines: Line[], book?: Book) {
  return rateGroups.flatMap(({ category }) => {
    const entries = lines.filter((line) => describePart(book, line.rateId).category === category)
    if (!entries.length) return []
    const total = entries.reduce((sum, line) => sum.plus(line.amount ?? 0), new Decimal(0))
    const incomplete = entries.some((line) => line.amount === null)
    return [{ category, entries, incomplete, subtotal: total.toNumber() }]
  })
}

function perimeter({ width, height }: { width: number; height: number }) {
  return new Decimal(width + height).times(2).div(1000)
}

const frameRate = systemFrameSlot

/** Synthetic item cost only. Adjustments apply once to the quote subtotal. */
// TODO: confirm cut allowances, overlaps, glass clearances, weight conversions and hardware quantities.
export function priceItem(design: Design, rates: Rates, book?: Book) {
  const lines: Line[] = []
  const missing = new Set<string>()
  let total = new Decimal(0)

  // Round one item's takeoff to four places and line costs to paise before scaling.
  function add(
    rateId: string,
    source: string,
    count: Decimal | number,
    detail: string,
    openingId?: string,
    cut?: Requirement,
  ) {
    const rate = rates[rateId]
    const perItem = new Decimal(count).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    const quantity = perItem.times(design.quantity).toNumber()
    let amount: number | null = null
    if (rate == null) {
      missing.add(rateId)
    } else {
      const cost = perItem.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).times(design.quantity)
      total = total.plus(cost)
      amount = cost.toNumber()
    }
    lines.push({
      rateId,
      source,
      quantity,
      detail,
      amount,
      openingId,
      ...(cut && {
        length: cut.length,
        pieces: cut.pieces && cut.pieces * design.quantity,
        weight: cut.weight && new Decimal(cut.weight).times(design.quantity).toNumber(),
      }),
    })
  }

  if (book) {
    for (const cut of fabrication(design, book))
      add(cut.part.id, cut.source, cut.quantity, cut.detail, cut.openingId, cut)
    return { lines, total: total.toNumber(), missing: [...missing] }
  }
  for (const [index, opening] of getOpenings(design).entries()) {
    const prefix = design.layout ? `A${index + 1} · ` : ''
    moduleMaterials(
      opening.design,
      (id, source, quantity, detail) => {
        add(id, prefix + source, quantity, detail, design.layout ? opening.id : undefined)
      },
      Boolean(prefix),
    )
  }
  lines.sort((a, b) => rateIds.indexOf(a.rateId as RateId) - rateIds.indexOf(b.rateId as RateId))
  return { lines, total: total.toNumber(), missing: [...missing] }
}

function cutLabel(mm: number) {
  return new Decimal(mm).toDecimalPlaces(3).toString()
}

function moduleMaterials(
  design: Design,
  add: (id: RateId, source: string, quantity: Decimal | number, detail: string) => void,
  split: boolean,
) {
  let coatedLength = perimeter(design)
  const door = isDoorSystem(design.system)
  const doubleDoor = design.system === 'doubleDoor'
  const fixed = design.system === 'fixed'
  const slider = isSliderSystem(design.system)
  const casementOrAwning = design.system === 'casement' || design.system === 'awning'
  add(frameRate[design.system], 'Frame', coatedLength, `2 × ${design.width} + 2 × ${design.height} mm`)
  for (const [index, { panel, sash, glass }] of panelBoxes(design).entries()) {
    const panelName =
      split || design.panelCount > 2 ? `Panel ${index + 1}` : panel === 'left' ? 'Left sash' : 'Right sash'
    const source = fixed
      ? 'Fixed pane'
      : doubleDoor
        ? index === 0
          ? 'Left door leaf'
          : 'Right door leaf'
        : door
          ? 'Door sash'
          : design.system === 'casement'
            ? 'Casement sash'
            : design.system === 'awning'
              ? 'Awning sash'
              : panelName
    const area = new Decimal(glass.width).times(glass.height).div(1_000_000)
    add(design.glass, source, area, `${cutLabel(glass.width)} × ${glass.height} mm`)
    add('gasket', source, perimeter(glass), 'Glass perimeter')
    if (fixed) continue

    coatedLength = coatedLength.plus(perimeter(sash))
    const rails = profileAt(design, index)
    for (const profile of profiles) {
      const edges = sides.filter((side) => rails[side] === profile)
      if (!edges.length) continue
      const horizontal = edges.filter((side) => side === 'top' || side === 'bottom').length
      const vertical = edges.length - horizontal
      const metres = new Decimal(horizontal * sash.width + vertical * sash.height).div(1000)
      const cuts = [
        horizontal && `${horizontal} × ${cutLabel(sash.width)}`,
        vertical && `${vertical} × ${sash.height}`,
      ]
        .filter(Boolean)
        .join(' + ')
      const density = reinforcementKgPerM[profile]
      const section = edges.length === 4 ? source : `${source} · ${edges.join(', ')}`
      add(profile, section, metres, `${cuts} mm`)
      add('reinforcement', section, metres.times(density), `${metres.toDecimalPlaces(4)} m × ${density} kg/m`)
    }
    add('screw', source, 16, '4 per corner')
    const activeDoorLeaf = !doubleDoor || (design.hinge === 'left' ? index === 0 : index === 1)
    if (activeDoorLeaf) add(design.handle, source, 1, '1 per sash')
    else add('flushBolt', source, 2, '2 on inactive leaf')
    if (door) {
      const leafSide = doubleDoor ? (index === 0 ? 'left' : 'right') : design.hinge
      add('hinge', source, doorHingeCount, `${doorHingeCount} on the ${leafSide} side`)
    } else if (casementOrAwning) {
      add('stay', source, 2, design.system === 'awning' ? '2 on the top rail' : `2 on the ${design.hinge} side`)
    }
  }
  // TODO: confirm actual mesh coverage, track allowances and support components.
  if (slider && design.mesh) {
    const width = design.width - 2 * frameWidth
    const height = design.height - 2 * frameWidth
    add('mesh', 'Frame', new Decimal(width).times(height).div(1_000_000), `${width} × ${height} mm`)
  }
  const product = door ? 'Door' : 'Window'
  add(design.finish, product, coatedLength, fixed ? 'Frame' : door ? 'Frame and sash' : 'Frame and all sashes')
  add('assembly', product, 1, door ? '1 per door' : '1 per window')
}

// TODO: confirm selling-price rules, percentages, tax basis and rounding before real use.
function percentage(base: Decimal, rate: number) {
  return base.times(rate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
}

export function priceQuote(quote: Quote) {
  const missing = new Set<string>()
  let subtotal = new Decimal(0)
  let baseMaterials = new Decimal(0)
  for (const item of quote.items) {
    const priced = priceItem(item, quote.rates, quote.book)
    for (const line of priced.lines) {
      if (describePart(quote.book, line.rateId).category !== 'Fabrication')
        baseMaterials = baseMaterials.plus(line.amount ?? 0)
    }
    subtotal = subtotal.plus(priced.total)
    priced.missing.forEach((id) => missing.add(id))
  }
  const extras = quote.extras ?? defaultExtras
  const waste = percentage(baseMaterials, extras.waste)
  const cost = subtotal.plus(waste).plus(extras.labor).plus(extras.transport).plus(extras.installation)
  const markup =
    extras.target === null
      ? percentage(cost, quote.adjustments.markup)
      : cost
          .times(extras.target)
          .div(new Decimal(100).minus(extras.target))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  const markedUp = cost.plus(markup)
  const discount = percentage(markedUp, quote.adjustments.discount)
  const net = markedUp.minus(discount)
  const tax = percentage(net, quote.adjustments.tax)
  const profit = net.minus(cost)
  return {
    materials: baseMaterials.toNumber(),
    fabrication: subtotal.minus(baseMaterials).toNumber(),
    waste: waste.toNumber(),
    cost: cost.toNumber(),
    selling: markedUp.toNumber(),
    net: net.toNumber(),
    profit: missing.size ? null : profit.toNumber(),
    margin: missing.size || net.isZero() ? null : profit.div(net).times(100).toDecimalPlaces(2).toNumber(),
    subtotal: subtotal.toNumber(),
    markup: markup.toNumber(),
    discount: discount.toNumber(),
    tax: tax.toNumber(),
    total: net.plus(tax).toNumber(),
    missing: [...missing],
  }
}

// Allocate whole paise using cumulative rounding so subsets add back to the full amount.
export function apportion(total: number, weights: number[]) {
  const sum = Decimal.sum(0, ...weights)
  let cumulative = new Decimal(0)
  let allocated = new Decimal(0)
  return weights.map((weight) => {
    cumulative = cumulative.plus(sum.isZero() ? 1 : weight)
    const target = cumulative
      .times(total)
      .div(sum.isZero() ? weights.length : sum)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    const amount = target.minus(allocated)
    allocated = target
    return amount.toNumber()
  })
}
export function customerLines(quote: Quote) {
  const amounts = priceQuote(quote)
  const costs = quote.items.map((item) => priceItem(item, quote.rates, quote.book).total)
  return apportion(amounts.selling, costs).map((amount, i) => ({
    amount,
    unit: new Decimal(amount).div(quote.items[i].quantity).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
  }))
}
