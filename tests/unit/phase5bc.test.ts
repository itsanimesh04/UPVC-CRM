import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createOrderFromQuote,
  decideRevision,
  diffRevisions,
  formatCurrency,
  issueRevision,
  makeDesign,
  orderBalance,
  priceQuote,
  quoteFromRevision,
  quoteSchema,
  rolePermissions,
  sampleMaster,
  snapshot,
  unlockNewDraftRevision,
  type OrgRole,
  type Quote,
} from '@shared'
import { redactText, redactValue } from '@shared/security/redact'
import { readSupabaseEnv } from '@/lib/supabase/client'
import { createWorkspace } from '@/store'
import {
  handleCreateOrder,
  handleIssueRevision,
  handleSaveQuote,
  type ServerDeps,
} from '../../backend/supabase/functions/_shared/handlers'

function memoryStorage() {
  const rows = new Map<string, string>()
  return {
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => {
      rows.set(key, value)
    },
  }
}

function baseQuote(): Quote {
  return quoteSchema.parse({
    id: '00000000-0000-4000-8000-000000000010',
    number: 'QT-0042',
    title: 'Skyline Villa',
    customerId: '00000000-0000-4000-8000-000000000020',
    date: '2026-12-22',
    items: [makeDesign('W01')],
    ...snapshot(sampleMaster),
  })
}

describe('Phase 5B · Revisions, Approvals, Orders and Business Settings', () => {
  it('freezes issued revisions so later catalog or draft edits never alter historical quotes', () => {
    const q1 = baseQuote()
    const { quote: withR1, revision: r1 } = issueRevision(q1, 'Alice', 'Initial quote')
    expect(withR1.status).toBe('quoted')
    expect(withR1.lockedRevisionId).toBe(r1.id)
    expect(r1.computed.total).toBe(26686.44)

    // Mutate master rates & unlock R2
    const modifiedMaster = structuredClone(sampleMaster)
    modifiedMaster.lists[0].rates.frame = 2000
    const unlocked = unlockNewDraftRevision(withR1)
    const draftR2: Quote = {
      ...unlocked,
      ...snapshot(modifiedMaster),
      items: [{ ...unlocked.items[0], width: 2400 }],
    }
    const { quote: withR2, revision: r2 } = issueRevision(draftR2, 'Alice', 'Widened to 2400 mm')
    expect(r2.revision).toBe(2)
    expect(withR2.revisions![0].approval.state).toBe('superseded')

    // R1 snapshot retains exact original total and rate even after master rate change.
    expect(priceQuote(quoteFromRevision(withR2, withR2.revisions![0])).total).toBe(26686.44)
    expect(withR2.revisions![0].computed.total).toBe(26686.44)
    expect(withR2.revisions![1].computed.total).toBeGreaterThan(26686.44)

    const diff = diffRevisions(withR2.revisions![0], withR2.revisions![1])
    expect(diff.entries[0].change).toBe('changed')
    expect(diff.totalDelta).toBe(11190.6)
    expect(() => decideRevision(withR2, withR2.revisions![0].id, 'approved', 'Alice')).toThrow(/superseded/i)
  })

  it('requires explicit provisional flag when issuing with missing rates', () => {
    const q = baseQuote()
    q.rates.frame = null
    expect(() => issueRevision(q, 'Alice', '')).toThrow(/missing rates/i)
    const { revision } = issueRevision(q, 'Alice', 'Provisional', true)
    expect(revision.provisional).toBe(true)
  })

  it('records approvals, converts to immutable orders and tracks shop stages & payments', () => {
    const store = createWorkspace(memoryStorage()).getState
    expect(store().issueQuoteRevision('Ready for signoff')).toBe(true)
    const revId = store().draft.revisions![0].id
    expect(store().decideQuoteRevision(revId, 'approved', 'Client signed', 'PO-889')).toBe(true)
    expect(store().draft.status).toBe('won')

    const order = store().convertQuoteToOrder({ revisionId: revId, poNumber: 'PO-889', dueDate: '2027-01-15' })
    expect(order).not.toBeNull()
    expect(order!.orderNumber).toBe('ORD-0001')
    expect(order!.computed.total).toBe(49080.18)

    expect(
      store().recordOrderPayment(order!.id, {
        date: '2026-12-22',
        amount: 20000,
        method: 'bank',
        reference: 'UTR1',
        note: '',
      }),
    ).toBe(true)
    const updatedOrder = store().orders[0]
    expect(orderBalance(updatedOrder)).toEqual({
      total: 49080.18,
      paid: 20000,
      balance: 29080.18,
    })

    // Reopening from storage preserves orders and business settings.
    expect(
      store().saveBusiness({ ...store().business, company: 'Apex Windows', defaultTax: 18, quotePrefix: 'EST' }),
    ).toBe(true)
    store().createQuote('Second job', store().customers[0].id)
    expect(store().draft.number).toBe('EST-0043')
    expect(store().draft.adjustments.tax).toBe(18)
    expect(formatCurrency(1234.5, 'USD')).toContain('$')
    expect(formatCurrency(1000, 'USD')).toBe('$1,000')
    expect(formatCurrency(1234.5, 'GBP')).toContain('£')
    expect(formatCurrency(1234.5, 'EUR')).toContain('€')
    expect(formatCurrency(1234.5, 'INR')).toBe('₹1,234.50')
  })

  it('enforces role permission matrix cleanly', () => {
    expect(rolePermissions('owner')).toMatchObject({
      canEditCatalog: true,
      canApproveRevisions: true,
      canEditQuotes: true,
    })
    expect(rolePermissions('estimator')).toMatchObject({
      canEditQuotes: true,
      canApproveRevisions: false,
      canEditCatalog: false,
    })
    expect(rolePermissions('workshop')).toMatchObject({
      canUpdateProduction: true,
      canEditQuotes: false,
      canViewCosts: false,
    })
    expect(rolePermissions('viewer')).toMatchObject({
      canUpdateProduction: false,
      canEditQuotes: false,
      canViewCosts: false,
    })
  })
})

describe('Phase 5C · Security, Tenant Isolation, Anti-Tampering and RLS Gates', () => {
  const orgA = '11111111-1111-4111-8111-111111111111'
  const orgB = '22222222-2222-4222-8222-222222222222'
  const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const custA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const quoteId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

  function mockDeps(
    overrides: Partial<{ userId: string | null; role: OrgRole | null; row: Record<string, unknown> | null }> = {},
  ): ServerDeps {
    const state = {
      userId: overrides.userId === undefined ? userA : overrides.userId,
      role: overrides.role === undefined ? ('estimator' as OrgRole) : overrides.role,
      row: overrides.row ?? null,
    }
    return {
      async getUser() {
        return state.userId ? { id: state.userId, email: 'u@example.com', displayName: 'Alice' } : null
      },
      async getMembership(orgId, userId) {
        if (orgId !== orgA || userId !== userA || !state.role) return null
        return { role: state.role, displayName: 'Alice' }
      },
      async getOrgPrefix() {
        return { quotePrefix: 'QT', orderPrefix: 'ORD' }
      },
      async getMaster() {
        return sampleMaster
      },
      async customerExistsInOrg(orgId, customerId) {
        return orgId === orgA && customerId === custA
      },
      async getQuoteRow() {
        return state.row
      },
      async saveQuoteAtomic(params) {
        if (params.p_expected_version && state.row && params.p_expected_version !== state.row.version) {
          throw new Error('Stale quote version. Refresh before saving.')
        }
        return {
          id: params.p_quote_id,
          org_id: params.p_org_id,
          customer_id: params.p_customer_id,
          number: 'QT-0001',
          title: params.p_title,
          quote_date: params.p_quote_date,
          status: params.p_status,
          version: state.row ? Number(state.row.version) + 1 : 1,
          book: params.p_book,
          paper: params.p_paper,
          installation: params.p_installation,
          extras: params.p_extras,
          items: params.p_items,
          rates: params.p_rates,
          adjustments: params.p_adjustments,
          computed_totals: params.p_computed_totals,
        }
      },
      async issueRevisionAtomic(params) {
        if (state.row && params.p_expected_version !== state.row.version) {
          throw new Error('Stale quote version.')
        }
        return { id: 'rev-1', label: 'R1', computed_totals: params.p_computed_totals, snapshot: params.p_snapshot }
      },
      async createOrderAtomic(params) {
        return { id: 'ord-1', order_number: 'ORD-0001', computed_totals: params.p_computed_totals }
      },
    }
  }

  it('denies anonymous requests, cross-tenant access and insufficient roles on Edge handlers', async () => {
    const q = baseQuote()
    const payload = {
      orgId: orgA,
      quote: { ...q, id: quoteId, customerId: custA },
    }
    expect((await handleSaveQuote(payload, mockDeps({ userId: null }))).status).toBe(401)
    expect((await handleSaveQuote({ ...payload, orgId: orgB }, mockDeps())).status).toBe(403)
    expect((await handleSaveQuote(payload, mockDeps({ role: 'viewer' }))).status).toBe(403)
    expect((await handleSaveQuote(payload, mockDeps({ role: 'workshop' }))).status).toBe(403)
    expect((await handleIssueRevision({ orgId: orgA, quoteId }, mockDeps({ role: 'viewer' }))).status).toBe(403)
    expect((await handleCreateOrder({ orgId: orgA, quoteId }, mockDeps({ role: 'workshop' }))).status).toBe(403)
  })

  it('ignores tampered client rates/totals, recomputes server-side and rejects stale updates', async () => {
    const q = baseQuote()
    const tamperedRates = { ...q.rates, frame: 1, clear: 1, standard: 1, assembly: 0 }
    const res = await handleSaveQuote(
      {
        orgId: orgA,
        quote: { ...q, id: quoteId, customerId: custA, rates: tamperedRates, computed_totals: { total: 1 } },
      },
      mockDeps(),
    )
    expect(res.status).toBe(200)
    // Server loaded sampleMaster rates rather than trusting client-supplied ₹1 rates on new quote creation.
    expect((res.body.computedTotals as { total: number }).total).toBe(26686.44)

    // Stale version conflict returns 409 and rejects save.
    const existingRow = {
      ...(res.body.quote as Record<string, unknown>),
      version: 3,
      locked_revision_id: null,
    }
    const staleRes = await handleSaveQuote(
      { orgId: orgA, expectedVersion: 2, quote: { ...q, id: quoteId, customerId: custA } },
      mockDeps({ row: existingRow }),
    )
    expect(staleRes.status).toBe(409)

    // Locked revision returns 409.
    const lockedRes = await handleSaveQuote(
      { orgId: orgA, expectedVersion: 3, quote: { ...q, id: quoteId, customerId: custA } },
      mockDeps({ row: { ...existingRow, locked_revision_id: 'rev-1' } }),
    )
    expect(lockedRes.status).toBe(409)
  })

  it('redacts tokens, secrets and customer PII and blocks service-role keys in VITE_*', () => {
    const raw = 'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.aaa.bbb email maya@example.com sb_secret_12345'
    const redacted = redactText(raw)
    expect(redacted).not.toContain('eyJhbGci')
    expect(redacted).not.toContain('maya@example.com')
    expect(redacted).not.toContain('sb_secret_12345')

    const obj = redactValue({
      token: 'abc',
      customer: { email: 'a@b.com', phone: '999', name: 'Safe' },
    }) as Record<string, unknown>
    expect(obj.token).toBe('[REDACTED]')
    expect((obj.customer as Record<string, unknown>).phone).toBe('[REDACTED]')

    const env = import.meta.env as Record<string, string | undefined>
    const prev = env.VITE_SUPABASE_PUBLISHABLE_KEY
    env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_secret_forbidden'
    expect(() => readSupabaseEnv()).toThrow(/Security violation/i)
    env.VITE_SUPABASE_PUBLISHABLE_KEY = prev
  })

  it('verifies every Postgres table in migrations enforces RLS, revokes anon access and guards authoritative totals', () => {
    const migDir = join(process.cwd(), 'backend', 'supabase', 'migrations')
    const sql = readdirSync(migDir)
      .sort()
      .map((f) => readFileSync(join(migDir, f), 'utf8'))
      .join('\n')

    const tables = [...sql.matchAll(/create table public\.([a-z_]+)/g)].map((m) => m[1])
    expect(tables.length).toBeGreaterThanOrEqual(8)
    for (const table of tables) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`)
      expect(sql).toContain(`alter table public.${table} force row level security;`)
    }
    expect(sql).toContain('revoke all on all tables in schema public from anon')
    expect(sql).toContain('trg_quotes_trusted_write')
    expect(sql).toContain('trg_revisions_immutable')
    expect(sql).toContain('trg_orders_trusted_write')
    expect(sql).toContain('to service_role')
    expect(createOrderFromQuote(baseQuote(), 'ORD-0001').computed.total).toBe(26686.44)
  })
})
