import type { SupabaseClient } from '@supabase/supabase-js'
import {
  businessSettingsSchema,
  currentMaster,
  customerSchema,
  masterSchema,
  orderSchema,
  quoteRevisionSchema,
  quoteSchema,
  sampleBusiness,
  sampleMaster,
  type BusinessSettings,
  type Customer,
  type Master,
  type Order,
  type OrgRole,
  type Quote,
  type QuoteRevision,
} from '@shared'
import { redactText } from '@shared/security/redact'
import type { Database, Json } from '@/lib/supabase/database.types'

export type OrgSummary = { id: string; name: string; role: OrgRole }
export type OrgMember = { userId: string; displayName: string; email: string; role: OrgRole }
export type OrgInvite = { id: string; orgId: string; email: string; role: OrgRole; expiresAt: string }

function mapRevisionRow(row: Database['public']['Tables']['quote_revisions']['Row']): QuoteRevision {
  return quoteRevisionSchema.parse({
    id: row.id,
    revision: row.revision,
    label: row.label,
    createdAt: row.created_at,
    createdBy: row.created_by_name || 'Estimator',
    note: row.note,
    provisional: row.provisional,
    snapshot: row.snapshot,
    computed: row.computed_totals,
    approval: {
      state: row.approval_state,
      decidedAt: row.decided_at ?? undefined,
      decidedBy: row.decided_by_name ?? undefined,
      decisionNote: row.decision_note ?? undefined,
      customerReference: row.customer_reference ?? undefined,
    },
  })
}

function mapQuoteRow(row: Database['public']['Tables']['quotes']['Row'], revisions: QuoteRevision[]): Quote {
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
    lockedRevisionId: row.locked_revision_id ?? undefined,
    revisions: revisions.filter((r) => r.revision > 0),
  })
}

function mapOrderRow(row: Database['public']['Tables']['orders']['Row']): Order {
  return orderSchema.parse({
    id: row.id,
    orderNumber: row.order_number,
    quoteId: row.quote_id,
    revisionId: row.revision_id ?? undefined,
    revisionLabel: row.revision_label,
    customerId: row.customer_id,
    title: row.title,
    status: row.status,
    createdAt: row.created_at,
    dueDate: row.due_date ?? undefined,
    poNumber: row.po_number,
    notes: row.notes,
    version: row.version,
    snapshot: row.snapshot,
    computed: row.computed_totals,
    production: row.production,
    installation: row.installation ?? undefined,
    payments: row.payments,
  })
}

export class SupabaseAdapter {
  constructor(private readonly client: SupabaseClient<Database>) {}

  async getSession() {
    const { data, error } = await this.client.auth.getSession()
    if (error) throw new Error(redactText(error.message))
    return data.session
  }

  async signIn(email: string, password: string) {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password })
    if (error) throw new Error(redactText(error.message))
    return data.session
  }

  async signUp(email: string, password: string, displayName: string) {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    })
    if (error) throw new Error(redactText(error.message))
    return data
  }

  async signOut() {
    const { error } = await this.client.auth.signOut()
    if (error) throw new Error(redactText(error.message))
  }

  async listOrganizations(): Promise<{ orgs: OrgSummary[]; invites: OrgInvite[] }> {
    const { data: memberships, error: mErr } = await this.client.from('org_memberships').select('org_id, role')
    if (mErr) throw new Error(redactText(mErr.message))

    const { data: orgRows, error: oErr } = await this.client.from('organizations').select('id, name')
    if (oErr) throw new Error(redactText(oErr.message))

    const nameById = new Map((orgRows ?? []).map((o) => [o.id, o.name]))
    const orgs: OrgSummary[] = (memberships ?? []).map((m) => ({
      id: m.org_id,
      name: nameById.get(m.org_id) ?? 'Workspace',
      role: m.role,
    }))

    const { data: invRows } = await this.client
      .from('org_invitations')
      .select('id, org_id, email, role, expires_at')
      .is('accepted_at', null)

    const invites: OrgInvite[] = (invRows ?? []).map((i) => ({
      id: i.id,
      orgId: i.org_id,
      email: i.email,
      role: i.role,
      expiresAt: i.expires_at,
    }))

    return { orgs, invites }
  }

  async createOrganization(name: string): Promise<string> {
    const { data, error } = await this.client.rpc('create_organization_workspace', {
      p_name: name,
      p_settings: sampleBusiness as unknown as Json,
      p_master: sampleMaster as unknown as Json,
    })
    if (error) throw new Error(redactText(error.message))
    return data
  }

  async acceptInvitation(invitationId: string): Promise<string> {
    const { data, error } = await this.client.rpc('accept_org_invitation', { p_invitation_id: invitationId })
    if (error) throw new Error(redactText(error.message))
    return data
  }

  async loadWorkspace(orgId: string, userId: string) {
    const [orgRes, memRes, membersRes, catRes, custRes, quoteRes, revRes, orderRes] = await Promise.all([
      this.client.from('organizations').select('*').eq('id', orgId).single(),
      this.client
        .from('org_memberships')
        .select('role, display_name')
        .eq('org_id', orgId)
        .eq('user_id', userId)
        .single(),
      this.client.from('org_memberships').select('user_id, display_name, email, role').eq('org_id', orgId),
      this.client.from('catalog_masters').select('*').eq('org_id', orgId).single(),
      this.client.from('customers').select('*').eq('org_id', orgId).order('name'),
      this.client.from('quotes').select('*').eq('org_id', orgId).order('updated_at', { ascending: false }),
      this.client.from('quote_revisions').select('*').eq('org_id', orgId).order('revision'),
      this.client.from('orders').select('*').eq('org_id', orgId).order('created_at', { ascending: false }),
    ])
    if (orgRes.error) throw new Error(redactText(orgRes.error.message))
    if (memRes.error) throw new Error(redactText(memRes.error.message))
    if (catRes.error) throw new Error(redactText(catRes.error.message))
    if (custRes.error) throw new Error(redactText(custRes.error.message))
    if (quoteRes.error) throw new Error(redactText(quoteRes.error.message))
    if (revRes.error) throw new Error(redactText(revRes.error.message))
    if (orderRes.error) throw new Error(redactText(orderRes.error.message))

    const business = businessSettingsSchema.parse({ ...sampleBusiness, ...(orgRes.data.settings as object) })
    const master = currentMaster(
      masterSchema.parse({
        definitions: catRes.data.definitions,
        lists: catRes.data.lists,
        defaultList: catRes.data.default_list,
      }),
    )
    const customers = (custRes.data ?? []).map((c) =>
      customerSchema.parse({
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        address: c.address,
        gstin: c.gstin || undefined,
        notes: c.notes || undefined,
      }),
    )
    const revByQuote = new Map<string, QuoteRevision[]>()
    for (const r of revRes.data ?? []) {
      const list = revByQuote.get(r.quote_id) ?? []
      list.push(mapRevisionRow(r))
      revByQuote.set(r.quote_id, list)
    }
    const quotes = (quoteRes.data ?? []).map((q) => mapQuoteRow(q, revByQuote.get(q.id) ?? []))
    const orders = (orderRes.data ?? []).map(mapOrderRow)
    const members: OrgMember[] = (membersRes.data ?? []).map((m) => ({
      userId: m.user_id,
      displayName: m.display_name || m.email || 'Member',
      email: m.email,
      role: m.role,
    }))

    return {
      orgName: orgRes.data.name,
      role: memRes.data.role,
      actorName: memRes.data.display_name || 'Member',
      members,
      records: { master, business, customers, quotes, orders },
    }
  }

  async saveCustomer(orgId: string, customer: Customer, isNew: boolean) {
    const fields = {
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      gstin: customer.gstin ?? '',
      notes: customer.notes ?? '',
    }
    const { error } = isNew
      ? await this.client.from('customers').insert({ id: customer.id, org_id: orgId, ...fields })
      : await this.client.from('customers').update(fields).eq('org_id', orgId).eq('id', customer.id)
    if (error) throw new Error(redactText(error.message))
  }

  async saveMaster(orgId: string, master: Master) {
    const { error } = await this.client
      .from('catalog_masters')
      .update({
        revision: master.definitions.revision,
        definitions: master.definitions as unknown as Json,
        lists: master.lists as unknown as Json,
        default_list: master.defaultList,
        updated_at: new Date().toISOString(),
      })
      .eq('org_id', orgId)
    if (error) throw new Error(redactText(error.message))
  }

  async saveBusiness(orgId: string, business: BusinessSettings) {
    const { error } = await this.client
      .from('organizations')
      .update({
        name: business.company,
        settings: business as unknown as Json,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orgId)
    if (error) throw new Error(redactText(error.message))
  }

  async saveQuote(orgId: string, quote: Quote): Promise<Quote> {
    const { data, error } = await this.client.functions.invoke('save-quote', {
      body: {
        orgId,
        expectedVersion: quote.version ?? null,
        quote: {
          id: quote.id,
          customerId: quote.customerId,
          number: quote.number,
          title: quote.title,
          date: quote.date,
          status: quote.status,
          items: quote.items,
          rates: quote.rates,
          adjustments: quote.adjustments,
          extras: quote.extras,
          book: quote.book,
          paper: quote.paper,
          installation: quote.installation,
        },
      },
    })
    if (error) throw new Error(redactText(error.message))
    if (data?.error) throw new Error(redactText(String(data.error)))
    return mapQuoteRow(data.quote, quote.revisions ?? [])
  }

  async issueRevision(
    orgId: string,
    quote: Quote,
    note: string,
    allowIncomplete: boolean,
  ): Promise<{ revision: QuoteRevision; quote: Quote }> {
    const { data, error } = await this.client.functions.invoke('issue-revision', {
      body: {
        orgId,
        quoteId: quote.id,
        expectedVersion: quote.version,
        note,
        allowIncomplete,
      },
    })
    if (error) throw new Error(redactText(error.message))
    if (data?.error) throw new Error(redactText(String(data.error)))
    const rev = mapRevisionRow(data.revision)
    const revisions = [
      ...(quote.revisions ?? []).map((r) =>
        r.approval.state === 'pending' ? { ...r, approval: { ...r.approval, state: 'superseded' as const } } : r,
      ),
      rev,
    ]
    return {
      revision: rev,
      quote: {
        ...quote,
        status: 'quoted',
        lockedRevisionId: rev.id,
        version: (quote.version ?? 1) + 1,
        revisions,
      },
    }
  }

  async decideRevision(
    orgId: string,
    quoteId: string,
    revisionId: string,
    decision: 'approved' | 'rejected',
    actorName: string,
    decisionNote: string,
    customerReference: string,
  ): Promise<QuoteRevision> {
    const { data, error } = await this.client.rpc('decide_quote_revision_atomic', {
      p_org_id: orgId,
      p_quote_id: quoteId,
      p_revision_id: revisionId,
      p_decision: decision,
      p_actor_name: actorName,
      p_decision_note: decisionNote,
      p_customer_ref: customerReference,
    })
    if (error) throw new Error(redactText(error.message))
    return mapRevisionRow(data)
  }

  async unlockDraft(orgId: string, quote: Quote): Promise<Quote> {
    const { data, error } = await this.client.rpc('unlock_quote_draft_atomic', {
      p_org_id: orgId,
      p_quote_id: quote.id,
      p_expected_version: quote.version ?? 1,
    })
    if (error) throw new Error(redactText(error.message))
    return mapQuoteRow(data, quote.revisions ?? [])
  }

  async createOrder(
    orgId: string,
    quoteId: string,
    options: { revisionId?: string; dueDate?: string; poNumber?: string; notes?: string },
  ): Promise<Order> {
    const { data, error } = await this.client.functions.invoke('create-order', {
      body: {
        orgId,
        quoteId,
        revisionId: options.revisionId,
        dueDate: options.dueDate,
        poNumber: options.poNumber ?? '',
        notes: options.notes ?? '',
      },
    })
    if (error) throw new Error(redactText(error.message))
    if (data?.error) throw new Error(redactText(String(data.error)))
    return mapOrderRow(data.order)
  }

  async updateOrder(orgId: string, order: Order): Promise<Order> {
    const { data, error } = await this.client.rpc('update_order_atomic', {
      p_org_id: orgId,
      p_order_id: order.id,
      p_expected_version: order.version,
      p_status: order.status,
      p_due_date: order.dueDate ?? null,
      p_po_number: order.poNumber,
      p_notes: order.notes,
      p_production: order.production as unknown as Json,
      p_installation: (order.installation ?? null) as unknown as Json,
      p_payments: order.payments as unknown as Json,
    })
    if (error) throw new Error(redactText(error.message))
    return mapOrderRow(data)
  }

  async inviteMember(orgId: string, userId: string, email: string, role: OrgRole) {
    if (role === 'owner') throw new Error('Owner role cannot be assigned via invite.')
    const { error } = await this.client.from('org_invitations').insert({
      org_id: orgId,
      email: email.trim().toLowerCase(),
      role,
      invited_by: userId,
    })
    if (error) throw new Error(redactText(error.message))
  }

  async updateMemberRole(orgId: string, userId: string, role: OrgRole) {
    if (role === 'owner') throw new Error('Owner role cannot be reassigned here.')
    const { error } = await this.client
      .from('org_memberships')
      .update({ role })
      .eq('org_id', orgId)
      .eq('user_id', userId)
    if (error) throw new Error(redactText(error.message))
  }
}
