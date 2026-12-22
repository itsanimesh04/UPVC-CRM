import { create } from 'zustand'
import { z } from 'zod'
import {
  businessSettingsSchema,
  createOrderFromQuote,
  currentMaster,
  customerSchema,
  decideRevision,
  defaultAdjustments,
  defaultExtras,
  formatOrderNumber,
  issueRevision,
  makeDesign,
  masterSchema,
  orderSchema,
  paperFromBusiness,
  quoteSchema,
  sampleBusiness,
  sampleMaster,
  snapshot,
  unlockNewDraftRevision,
  type BusinessSettings,
  type Customer,
  type Design,
  type Master,
  type Order,
  type OrgRole,
  type Payment,
  type Quote,
  type System,
} from '@shared'

export interface Records {
  master: Master
  business: BusinessSettings
  customers: Customer[]
  quotes: Quote[]
  orders: Order[]
}

export interface Workspace extends Records {
  saveMaster(master: Master): boolean
  saveBusiness(business: BusinessSettings): boolean
  draft: Quote
  activeId: string
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  storageError: string | null
  role: OrgRole
  actorName: string
  mode: 'demo' | 'supabase'
  activeOrgId: string | null
  activeOrgName: string
  addCustomer: (customer: Customer) => void
  updateCustomer: (customer: Customer) => void
  createQuote: (title: string, customerId: string, system?: System) => void
  openQuote: (id: string) => void
  save: () => boolean
  selectItem: (id: string) => void
  addItem: (item: Design) => void
  removeItem: (id: string) => void
  editItem: (item: Design) => void
  editQuote: (quote: Quote) => void
  issueQuoteRevision: (note?: string, allowIncomplete?: boolean) => boolean
  decideQuoteRevision: (
    revisionId: string,
    decision: 'approved' | 'rejected',
    decisionNote?: string,
    customerReference?: string,
  ) => boolean
  unlockQuoteDraft: () => boolean
  convertQuoteToOrder: (options?: {
    revisionId?: string
    dueDate?: string
    poNumber?: string
    notes?: string
  }) => Order | null
  updateOrder: (order: Order) => boolean
  recordOrderPayment: (orderId: string, payment: Omit<Payment, 'id'>) => boolean
  hydrateCloudState: (payload: {
    records: Records
    role: OrgRole
    actorName: string
    orgId: string
    orgName: string
  }) => void
  applyServerQuote: (quote: Quote) => void
  applyServerOrder: (order: Order) => void
  setStorageError: (msg: string | null) => void
  undo: () => void
  redo: () => void
}

function localDate(daysAgo = 0) {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function livingRoom() {
  return { ...makeDesign('W01'), location: 'Living room', width: 1800, height: 1200 }
}

function samples(): Records {
  const customers = [
    {
      id: 'maya',
      name: 'Maya Rao',
      phone: '+91 00000 00042',
      email: 'maya@example.com',
      address: '14 Maple Lane, Bengaluru',
    },
    {
      id: 'tara',
      name: 'Tara Iyer',
      phone: '+91 00000 00041',
      email: 'tara@example.com',
      address: '8 Cedar Grove, Pune',
    },
    {
      id: 'nikhil',
      name: 'Nikhil Shah',
      phone: '+91 00000 00040',
      email: 'nikhil@example.com',
      address: '22 Orchard Road, Mumbai',
    },
  ]
  const quotes = [
    {
      id: 'maple',
      number: 'QT-0042',
      title: 'Maple Residence',
      customerId: 'maya',
      date: localDate(),
      ...snapshot(sampleMaster),
      items: [
        { ...livingRoom(), id: 'maple-1' },
        { ...makeDesign('W02'), id: 'maple-2', location: 'Bedroom', width: 1500, height: 1050 },
      ],
    },
    {
      id: 'cedar',
      number: 'QT-0041',
      title: 'Cedar Studio',
      customerId: 'tara',
      date: localDate(2),
      ...snapshot(sampleMaster),
      items: [{ ...makeDesign('W01'), id: 'cedar-1', location: 'Office', width: 2100, height: 1500 }],
    },
    {
      id: 'orchard',
      number: 'QT-0040',
      title: 'Orchard House',
      customerId: 'nikhil',
      date: localDate(5),
      ...snapshot(sampleMaster),
      items: [{ ...livingRoom(), id: 'orchard-1', quantity: 2 }],
    },
  ]
  return dataSchema.parse({
    version: 1,
    business: sampleBusiness,
    customers,
    quotes,
    orders: [],
  })
}

function uniqueIds(rows: { id: string }[]) {
  return new Set(rows.map((row) => row.id)).size === rows.length
}

const localQuote = quoteSchema.refine(
  (q) =>
    q.items.length > 0 &&
    /^[A-Za-z0-9-]+-\d{4,}$/.test(q.number) &&
    Number.isSafeInteger(Number(q.number.split('-').pop())),
)

const dataSchema = z
  .object({
    version: z.literal(1),
    master: masterSchema.default(sampleMaster).transform(currentMaster),
    business: businessSettingsSchema.default(sampleBusiness),
    customers: z.array(customerSchema).min(1),
    quotes: z.array(localQuote).min(1),
    orders: z.array(orderSchema).default([]),
  })
  .refine(
    ({ customers, quotes, orders }) =>
      uniqueIds(customers) &&
      uniqueIds(quotes) &&
      uniqueIds(orders) &&
      new Set(quotes.map((q) => q.number)).size === quotes.length &&
      new Set(orders.map((o) => o.orderNumber)).size === orders.length &&
      quotes.every((q) => customers.some((c) => c.id === q.customerId)),
  )

const focusSchema = z.object({ quoteId: z.string(), itemIds: z.record(z.string(), z.string()) })
const dataKey = 'sill.demo.workspace'
const focusKey = 'sill.demo.selection'
type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>
const browserStorage: DemoStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
}

// Persist only validated snapshots. Changing selection in another tab must not stale a draft.
function demoAdapter(storage: DemoStorage) {
  let baseline: string | null = null
  let loadError: string | null = null
  let records: Records
  let focus: z.infer<typeof focusSchema> = { quoteId: '', itemIds: {} }
  try {
    baseline = storage.getItem(dataKey)
    records = baseline === null ? samples() : dataSchema.parse(JSON.parse(baseline))
  } catch {
    records = samples()
    loadError = 'Cannot read local demo data. Showing sample records without overwriting saved data.'
  }
  try {
    const raw = storage.getItem(focusKey)
    if (raw) focus = focusSchema.parse(JSON.parse(raw))
  } catch {
    // Missing or invalid selection metadata never invalidates saved quotes.
  }

  function persist({ customers, quotes, master, business, orders }: Records) {
    if (loadError) return loadError
    const result = dataSchema.safeParse({ version: 1, customers, quotes, master, business, orders })
    if (!result.success) return 'Cannot save. Check the customer, quote and design details.'
    try {
      if (storage.getItem(dataKey) !== baseline) {
        return 'Another tab changed the saved data. Copy your changes before reloading.'
      }
      const next = JSON.stringify(result.data)
      storage.setItem(dataKey, next)
      baseline = next
      return null
    } catch {
      return 'Cannot save to this browser. Check storage permissions and free space, then try again.'
    }
  }

  function remember(quoteId: string, itemId: string) {
    focus = { quoteId, itemIds: { ...focus.itemIds, [quoteId]: itemId } }
    try {
      storage.setItem(focusKey, JSON.stringify(focus))
    } catch {
      // Current selection is optional. Quote persistence reports errors independently.
    }
  }
  return {
    records,
    loadError,
    persist,
    remember,
    current: records.quotes.find((q) => q.id === focus.quoteId) ?? records.quotes[0],
    selected: (q: Quote) => q.items.find((item) => item.id === focus.itemIds[q.id]) ?? q.items[0],
  }
}

const same = (a: Quote, b?: Quote) => JSON.stringify(a) === JSON.stringify(b)

export function createWorkspace(storage: DemoStorage = browserStorage) {
  const adapter = demoAdapter(storage)
  const { records, current } = adapter
  return create<Workspace>((set, get) => {
    const past: Quote[] = []
    const future: Quote[] = []

    function show(draft: Quote, activeId = get().activeId) {
      const saved = get().quotes.find((q) => q.id === draft.id)
      set({
        draft,
        dirty: !same(draft, saved),
        activeId: draft.items.some((item) => item.id === activeId) ? activeId : draft.items[0].id,
        canUndo: past.length > 0,
        canRedo: future.length > 0,
      })
    }
    function start(quote: Quote) {
      past.length = future.length = 0
      show(quote, adapter.selected(quote).id)
    }
    function apply(next: Quote, activeId?: string) {
      const { draft, customers } = get()
      const parsed = localQuote.safeParse(next)
      if (
        !parsed.success ||
        next.id !== draft.id ||
        next.number !== draft.number ||
        !customers.some((c) => c.id === next.customerId) ||
        same(parsed.data, draft)
      )
        return
      past.push(draft)
      if (past.length > 100) past.shift()
      future.length = 0
      show(parsed.data, activeId)
    }
    function persistRecords(next: Partial<Records>) {
      const state = get()
      const merged: Records = {
        master: next.master ?? state.master,
        business: next.business ?? state.business,
        customers: next.customers ?? state.customers,
        quotes: next.quotes ?? state.quotes,
        orders: next.orders ?? state.orders,
      }
      if (state.mode === 'supabase') {
        set({ ...merged, storageError: null })
        return true
      }
      const storageError = adapter.persist(merged)
      if (storageError) {
        set({ storageError })
        return false
      }
      set({ ...merged, storageError: null })
      return true
    }

    return {
      customers: records.customers,
      quotes: records.quotes,
      orders: records.orders,
      draft: current,
      master: records.master,
      business: records.business,
      role: 'owner',
      actorName: 'Demo estimator',
      mode: 'demo',
      activeOrgId: null,
      activeOrgName: 'Demo workspace',
      saveMaster(master) {
        return persistRecords({ master })
      },
      saveBusiness(business) {
        const parsed = businessSettingsSchema.safeParse(business)
        if (!parsed.success) {
          set({ storageError: parsed.error.issues[0].message })
          return false
        }
        return persistRecords({ business: parsed.data })
      },
      activeId: adapter.selected(current).id,
      dirty: false,
      canUndo: false,
      canRedo: false,
      storageError: adapter.loadError,
      addCustomer(customer) {
        persistRecords({ customers: [customer, ...get().customers] })
      },
      updateCustomer(customer) {
        persistRecords({ customers: get().customers.map((c) => (c.id === customer.id ? customer : c)) })
      },
      createQuote(title, customerId, system = 'slider') {
        const { customers, quotes, business, master } = get()
        if (!title.trim() || !customers.some((c) => c.id === customerId)) return
        const seqs = quotes.map((q) => Number(q.number.split('-').pop() ?? 0)).filter(Number.isFinite)
        const next = (seqs.length ? Math.max(...seqs) : 0) + 1
        const prefix = business.quotePrefix || 'QT'
        const hasCustomBusiness = JSON.stringify(business) !== JSON.stringify(sampleBusiness)
        const adjustments = {
          ...defaultAdjustments,
          ...(business.defaultMarkup ? { markup: business.defaultMarkup } : {}),
          ...(business.defaultTax ? { tax: business.defaultTax } : {}),
        }
        const extras = business.defaultWaste ? { ...defaultExtras, waste: business.defaultWaste } : undefined
        const paper = hasCustomBusiness ? paperFromBusiness(business) : undefined
        const codePrefix = system === 'door' || system === 'doubleDoor' ? 'D01' : 'W01'
        start(
          localQuote.parse({
            id: crypto.randomUUID(),
            number: `${prefix}-${String(next).padStart(4, '0')}`,
            title: title.trim(),
            customerId,
            date: localDate(),
            ...snapshot(master),
            adjustments,
            ...(extras ? { extras } : {}),
            ...(paper ? { paper } : {}),
            items: [system === 'slider' ? livingRoom() : makeDesign(codePrefix, system)],
          }),
        )
      },
      openQuote(id) {
        const quote = get().quotes.find((q) => q.id === id)
        if (!quote) return
        start(quote)
        adapter.remember(id, get().activeId)
      },
      save() {
        const { draft, quotes, activeId } = get()
        const updated = quotes.some((q) => q.id === draft.id)
          ? quotes.map((q) => (q.id === draft.id ? draft : q))
          : [draft, ...quotes]
        if (!persistRecords({ quotes: updated })) return false
        adapter.remember(draft.id, activeId)
        set({ dirty: false })
        return true
      },
      selectItem(id) {
        const { draft, quotes } = get()
        if (!draft.items.some((item) => item.id === id)) return
        set({ activeId: id })
        if (quotes.find((q) => q.id === draft.id)?.items.some((item) => item.id === id)) {
          adapter.remember(draft.id, id)
        }
      },
      addItem(item) {
        const { draft } = get()
        apply({ ...draft, items: [...draft.items, item] }, item.id)
      },
      removeItem(id) {
        const { draft } = get()
        apply({ ...draft, items: draft.items.filter((item) => item.id !== id) })
      },
      editItem(item) {
        const { draft } = get()
        apply({ ...draft, items: draft.items.map((it) => (it.id === item.id ? item : it)) })
      },
      editQuote(quote) {
        apply(quote)
      },
      issueQuoteRevision(note = '', allowIncomplete = false) {
        const state = get()
        try {
          const { quote: next } = issueRevision(state.draft, state.actorName, note, allowIncomplete)
          const updatedQuotes = state.quotes.some((q) => q.id === next.id)
            ? state.quotes.map((q) => (q.id === next.id ? next : q))
            : [next, ...state.quotes]
          if (!persistRecords({ quotes: updatedQuotes })) return false
          past.length = future.length = 0
          set({ draft: next, dirty: false, canUndo: false, canRedo: false })
          return true
        } catch (err) {
          set({ storageError: err instanceof Error ? err.message : 'Cannot issue revision.' })
          return false
        }
      },
      decideQuoteRevision(revisionId, decision, decisionNote = '', customerReference = '') {
        const state = get()
        try {
          const next = decideRevision(
            state.draft,
            revisionId,
            decision,
            state.actorName,
            decisionNote,
            customerReference,
          )
          const updatedQuotes = state.quotes.some((q) => q.id === next.id)
            ? state.quotes.map((q) => (q.id === next.id ? next : q))
            : [next, ...state.quotes]
          if (!persistRecords({ quotes: updatedQuotes })) return false
          set({ draft: next, dirty: false })
          return true
        } catch (err) {
          set({ storageError: err instanceof Error ? err.message : 'Cannot record decision.' })
          return false
        }
      },
      unlockQuoteDraft() {
        const state = get()
        const next = unlockNewDraftRevision(state.draft)
        const updatedQuotes = state.quotes.some((q) => q.id === next.id)
          ? state.quotes.map((q) => (q.id === next.id ? next : q))
          : [next, ...state.quotes]
        if (!persistRecords({ quotes: updatedQuotes })) return false
        set({ draft: next, dirty: false })
        return true
      },
      convertQuoteToOrder(options = {}) {
        const state = get()
        const seqs = state.orders
          .map((o) => Number(o.orderNumber.split('-').pop() ?? 0))
          .filter(Number.isFinite)
        const nextSeq = (seqs.length ? Math.max(...seqs) : 0) + 1
        const orderNumber = formatOrderNumber(state.business.orderPrefix || 'ORD', nextSeq)
        try {
          const order = createOrderFromQuote(state.draft, orderNumber, options)
          const nextQuote: Quote =
            state.draft.status === 'won' ? state.draft : { ...state.draft, status: 'won' }
          const updatedQuotes = state.quotes.some((q) => q.id === nextQuote.id)
            ? state.quotes.map((q) => (q.id === nextQuote.id ? nextQuote : q))
            : [nextQuote, ...state.quotes]
          if (!persistRecords({ orders: [order, ...state.orders], quotes: updatedQuotes })) return null
          set({ draft: nextQuote, dirty: false })
          return order
        } catch (err) {
          set({ storageError: err instanceof Error ? err.message : 'Cannot create order.' })
          return null
        }
      },
      updateOrder(order) {
        const parsed = orderSchema.safeParse(order)
        if (!parsed.success) {
          set({ storageError: parsed.error.issues[0].message })
          return false
        }
        return persistRecords({
          orders: get().orders.map((o) => (o.id === parsed.data.id ? parsed.data : o)),
        })
      },
      recordOrderPayment(orderId, payment) {
        const state = get()
        const target = state.orders.find((o) => o.id === orderId)
        if (!target) return false
        const next: Order = {
          ...target,
          payments: [...target.payments, { ...payment, id: crypto.randomUUID() }],
        }
        return state.updateOrder(next)
      },
      hydrateCloudState({ records: nextRecords, role, actorName, orgId, orgName }) {
        past.length = future.length = 0
        const firstQuote = nextRecords.quotes[0] ?? localQuote.parse({
          id: crypto.randomUUID(),
          number: `${nextRecords.business.quotePrefix}-0001`,
          title: 'First quotation',
          customerId: nextRecords.customers[0].id,
          date: localDate(),
          ...snapshot(nextRecords.master),
          items: [livingRoom()],
        })
        set({
          ...nextRecords,
          draft: firstQuote,
          activeId: firstQuote.items[0].id,
          dirty: false,
          canUndo: false,
          canRedo: false,
          storageError: null,
          role,
          actorName,
          mode: 'supabase',
          activeOrgId: orgId,
          activeOrgName: orgName,
        })
      },
      applyServerQuote(quote) {
        const state = get()
        const updatedQuotes = state.quotes.some((q) => q.id === quote.id)
          ? state.quotes.map((q) => (q.id === quote.id ? quote : q))
          : [quote, ...state.quotes]
        past.length = future.length = 0
        set({
          quotes: updatedQuotes,
          draft: state.draft.id === quote.id ? quote : state.draft,
          dirty: false,
          canUndo: false,
          canRedo: false,
          storageError: null,
        })
      },
      applyServerOrder(order) {
        const state = get()
        const exists = state.orders.some((o) => o.id === order.id)
        const orders = exists
          ? state.orders.map((o) => (o.id === order.id ? order : o))
          : [order, ...state.orders]
        set({ orders, storageError: null })
      },
      setStorageError(msg) {
        set({ storageError: msg })
      },
      undo() {
        const previous = past.pop()
        if (!previous) return
        future.push(get().draft)
        show(previous)
      },
      redo() {
        const next = future.pop()
        if (!next) return
        past.push(get().draft)
        show(next)
      },
    }
  })
}

export const useWorkspace = createWorkspace()
