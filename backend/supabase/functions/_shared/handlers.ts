import { z } from 'zod'
import {
  bindDesign,
  bookSchema,
  createOrderFromQuote,
  designSchema,
  extrasSchema,
  adjustmentsSchema,
  issueRevision,
  masterSchema,
  paperSchema,
  priceQuote,
  quoteSchema,
  quoteStatuses,
  ratesSchema,
  rolePermissions,
  snapshot,
  type OrgRole,
  type Quote,
} from '../../../../shared/index'
import { redactText } from '../../../../shared/security/redact'

export type HandlerResult = {
  status: number
  body: Record<string, unknown>
}

export interface ServerDeps {
  getUser: () => Promise<{ id: string; email?: string; displayName?: string } | null>
  getMembership: (orgId: string, userId: string) => Promise<{ role: OrgRole; displayName: string } | null>
  getOrgPrefix: (orgId: string) => Promise<{ quotePrefix: string; orderPrefix: string }>
  getMaster: (orgId: string) => Promise<unknown | null>
  customerExistsInOrg: (orgId: string, customerId: string) => Promise<boolean>
  getQuoteRow: (orgId: string, quoteId: string) => Promise<Record<string, unknown> | null>
  saveQuoteAtomic: (params: Record<string, unknown>) => Promise<Record<string, unknown>>
  issueRevisionAtomic: (params: Record<string, unknown>) => Promise<Record<string, unknown>>
  createOrderAtomic: (params: Record<string, unknown>) => Promise<Record<string, unknown>>
}

const saveQuoteInputSchema = z.object({
  orgId: z.string().uuid(),
  expectedVersion: z.number().int().positive().nullable().optional(),
  reloadCatalogListId: z.string().optional(),
  quote: z.object({
    id: z.string().uuid(),
    customerId: z.string().uuid(),
    number: z.string().min(1).optional(),
    title: z.string().trim().min(1).max(120),
    date: z.iso.date(),
    status: z.enum(quoteStatuses).default('draft'),
    items: z.array(designSchema).min(1),
    rates: ratesSchema,
    adjustments: adjustmentsSchema,
    extras: extrasSchema.optional(),
    book: bookSchema.optional(),
    paper: paperSchema.optional(),
    installation: z.record(z.string(), z.unknown()).optional(),
  }),
})

const issueRevisionInputSchema = z.object({
  orgId: z.string().uuid(),
  quoteId: z.string().uuid(),
  expectedVersion: z.number().int().positive().optional(),
  note: z.string().max(400).default(''),
  allowIncomplete: z.boolean().default(false),
})

const createOrderInputSchema = z.object({
  orgId: z.string().uuid(),
  quoteId: z.string().uuid(),
  revisionId: z.string().uuid().optional(),
  dueDate: z.string().optional(),
  poNumber: z.string().max(80).default(''),
  notes: z.string().max(600).default(''),
})

function safeError(status: number, message: string): HandlerResult {
  return { status, body: { error: redactText(message) } }
}

function hydrateQuoteFromRow(row: Record<string, unknown>): Quote {
  return quoteSchema.parse({
    id: row.id,
    number: row.number,
    title: row.title,
    customerId: row.customer_id,
    date: row.quote_date,
    status: row.status,
    version: row.version,
    book: row.book ?? undefined,
    paper: row.paper ?? undefined,
    installation: row.installation ?? undefined,
    extras: row.extras ?? undefined,
    items: row.items,
    rates: row.rates,
    adjustments: row.adjustments,
    lockedRevisionId: (row.locked_revision_id as string | null) ?? undefined,
  })
}

export async function handleSaveQuote(rawBody: unknown, deps: ServerDeps): Promise<HandlerResult> {
  const user = await deps.getUser()
  if (!user) return safeError(401, 'Authentication required.')

  const parsedInput = saveQuoteInputSchema.safeParse(rawBody)
  if (!parsedInput.success) {
    return safeError(400, parsedInput.error.issues[0].message)
  }

  const { orgId, expectedVersion, reloadCatalogListId, quote: clientQuote } = parsedInput.data
  const membership = await deps.getMembership(orgId, user.id)
  if (!membership || !rolePermissions(membership.role).canEditQuotes) {
    return safeError(403, 'You do not have permission to edit quotes in this organization.')
  }

  const customerOk = await deps.customerExistsInOrg(orgId, clientQuote.customerId)
  if (!customerOk) {
    return safeError(400, 'Customer does not belong to this organization.')
  }

  // Always load trusted catalog data from the server database.
  const rawMaster = await deps.getMaster(orgId)
  const master = rawMaster ? masterSchema.safeParse(rawMaster) : null
  if (!master?.success) {
    return safeError(500, 'Organization catalog is missing or invalid.')
  }

  const existingRow = await deps.getQuoteRow(orgId, clientQuote.id)
  if (existingRow?.locked_revision_id) {
    return safeError(409, 'Quote revision is locked. Unlock a new draft revision before editing.')
  }

  // Bind items & rates strictly against trusted catalog definitions when creating or reloading list.
  let authoritativeBook = clientQuote.book
  let authoritativeRates = clientQuote.rates
  if (!existingRow || reloadCatalogListId) {
    const snap = snapshot(master.data, reloadCatalogListId ?? master.data.defaultList)
    authoritativeBook = snap.book
    authoritativeRates = snap.rates
  } else if (existingRow.book) {
    const parsedBook = bookSchema.safeParse(existingRow.book)
    if (parsedBook.success) authoritativeBook = parsedBook.data
  }

  const normalizedQuote = quoteSchema.safeParse({
    ...clientQuote,
    number: (existingRow?.number as string | undefined) ?? clientQuote.number ?? 'QT-0001',
    book: authoritativeBook,
    rates: authoritativeRates,
    items: clientQuote.items.map((item) => bindDesign(item, authoritativeBook)),
  })
  if (!normalizedQuote.success) {
    return safeError(400, normalizedQuote.error.issues[0].message)
  }

  // Recompute authoritative totals server-side; any client-supplied totals are ignored.
  const computedTotals = priceQuote(normalizedQuote.data)
  const { quotePrefix } = await deps.getOrgPrefix(orgId)

  try {
    const savedRow = await deps.saveQuoteAtomic({
      p_org_id: orgId,
      p_actor_id: user.id,
      p_quote_id: normalizedQuote.data.id,
      p_expected_version: existingRow ? (expectedVersion ?? null) : null,
      p_customer_id: normalizedQuote.data.customerId,
      p_title: normalizedQuote.data.title,
      p_quote_date: normalizedQuote.data.date,
      p_status: normalizedQuote.data.status,
      p_book: normalizedQuote.data.book ?? null,
      p_paper: normalizedQuote.data.paper ?? null,
      p_installation: normalizedQuote.data.installation ?? null,
      p_extras: normalizedQuote.data.extras ?? null,
      p_items: normalizedQuote.data.items,
      p_rates: normalizedQuote.data.rates,
      p_adjustments: normalizedQuote.data.adjustments,
      p_computed_totals: computedTotals,
      p_prefix: quotePrefix,
    })
    return { status: 200, body: { quote: savedRow, computedTotals } }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to save quote.'
    const status = /stale|version/i.test(msg) ? 409 : /permission|locked/i.test(msg) ? 403 : 400
    return safeError(status, msg)
  }
}

export async function handleIssueRevision(rawBody: unknown, deps: ServerDeps): Promise<HandlerResult> {
  const user = await deps.getUser()
  if (!user) return safeError(401, 'Authentication required.')

  const parsedInput = issueRevisionInputSchema.safeParse(rawBody)
  if (!parsedInput.success) return safeError(400, parsedInput.error.issues[0].message)

  const { orgId, quoteId, expectedVersion, note, allowIncomplete } = parsedInput.data
  const membership = await deps.getMembership(orgId, user.id)
  if (!membership || !rolePermissions(membership.role).canEditQuotes) {
    return safeError(403, 'Permission denied to issue quote revisions.')
  }

  const row = await deps.getQuoteRow(orgId, quoteId)
  if (!row) return safeError(404, 'Quote not found in organization.')

  const quote = hydrateQuoteFromRow(row)
  try {
    const actorName = membership.displayName || user.displayName || 'Estimator'
    const { revision } = issueRevision(quote, actorName, note, allowIncomplete)
    const revRow = await deps.issueRevisionAtomic({
      p_org_id: orgId,
      p_actor_id: user.id,
      p_quote_id: quoteId,
      p_expected_version: expectedVersion ?? row.version,
      p_note: revision.note,
      p_provisional: revision.provisional,
      p_snapshot: revision.snapshot,
      p_computed_totals: revision.computed,
      p_actor_name: actorName,
    })
    return { status: 200, body: { revision: revRow, computedTotals: revision.computed } }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to issue revision.'
    const status = /stale|version/i.test(msg) ? 409 : /missing rates/i.test(msg) ? 422 : 400
    return safeError(status, msg)
  }
}

export async function handleCreateOrder(rawBody: unknown, deps: ServerDeps): Promise<HandlerResult> {
  const user = await deps.getUser()
  if (!user) return safeError(401, 'Authentication required.')

  const parsedInput = createOrderInputSchema.safeParse(rawBody)
  if (!parsedInput.success) return safeError(400, parsedInput.error.issues[0].message)

  const { orgId, quoteId, revisionId, dueDate, poNumber, notes } = parsedInput.data
  const membership = await deps.getMembership(orgId, user.id)
  if (!membership || !rolePermissions(membership.role).canConvertOrder) {
    return safeError(403, 'Permission denied to create orders.')
  }

  const row = await deps.getQuoteRow(orgId, quoteId)
  if (!row) return safeError(404, 'Quote not found in organization.')

  const quote = hydrateQuoteFromRow(row)
  const { orderPrefix } = await deps.getOrgPrefix(orgId)
  try {
    const order = createOrderFromQuote(quote, `${orderPrefix}-0001`, {
      revisionId,
      dueDate,
      poNumber,
      notes,
    })
    const saved = await deps.createOrderAtomic({
      p_org_id: orgId,
      p_actor_id: user.id,
      p_quote_id: quoteId,
      p_revision_id: order.revisionId ?? null,
      p_due_date: order.dueDate ?? null,
      p_po_number: order.poNumber,
      p_notes: order.notes,
      p_snapshot: order.snapshot,
      p_computed_totals: order.computed,
      p_production: order.production,
      p_installation: order.installation ?? null,
      p_prefix: orderPrefix,
    })
    return { status: 200, body: { order: saved } }
  } catch (err) {
    return safeError(400, err instanceof Error ? err.message : 'Failed to create order.')
  }
}
