import { useState, type FormEvent } from 'react'
import { ArrowLeft, CheckSquare, CreditCard, Factory, Plus, Printer, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Heading, TextField } from '@/components/controls'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  formatCurrency,
  orderBalance,
  orderStatusNames,
  orderStatuses,
  productionStageNames,
  productionStages,
  quoteFromOrder,
  rolePermissions,
  type Order,
  type OrderStatus,
  type Payment,
  type ProductionStage,
  type Quote,
} from '@shared'
import { useWorkspace } from '@/store'

export type OrderActions = {
  onCreateOrder?: (options: {
    revisionId?: string
    dueDate?: string
    poNumber?: string
    notes?: string
  }) => Promise<Order | null> | Order | null
  onUpdateOrder?: (order: Order) => Promise<boolean> | boolean
  onRecordPayment?: (orderId: string, payment: Omit<Payment, 'id'>) => Promise<boolean> | boolean
  onOpenWorkshop?: (orderQuote: Quote) => void
}

export function OrdersPanel({
  initialConvert,
  initialRevisionId,
  onCreateOrder,
  onUpdateOrder,
  onRecordPayment,
  onOpenWorkshop,
  close,
}: OrderActions & {
  initialConvert?: boolean
  initialRevisionId?: string
  close(): void
}) {
  const { orders, customers, draft, business, role, convertQuoteToOrder, updateOrder, recordOrderPayment } =
    useWorkspace()
  const perms = rolePermissions(role)
  const [creating, setCreating] = useState(!!initialConvert)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState<'all' | OrderStatus>('all')
  const [revisionId, setRevisionId] = useState(initialRevisionId ?? '')
  const [dueDate, setDueDate] = useState('')
  const [poNumber, setPoNumber] = useState('')
  const [notes, setNotes] = useState('')

  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState<Payment['method']>('bank')
  const [payRef, setPayRef] = useState('')
  const [busy, setBusy] = useState(false)

  const selected = orders.find((o) => o.id === selectedId) ?? null
  const filtered = orders.filter((o) => {
    if (stage !== 'all' && o.status !== stage) return false
    const cust = customers.find((c) => c.id === o.customerId)
    return [o.orderNumber, o.title, o.poNumber, cust?.name ?? '']
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })

  async function submitNewOrder(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const payload = { revisionId: revisionId || undefined, dueDate, poNumber, notes }
      const created = onCreateOrder ? await onCreateOrder(payload) : convertQuoteToOrder(payload)
      if (created) {
        setCreating(false)
        setSelectedId(created.id)
        toast.success(`Order ${created.orderNumber} created`)
      } else {
        const err = useWorkspace.getState().storageError
        if (err) toast.error(err)
      }
    } finally {
      setBusy(false)
    }
  }

  async function saveOrderChange(next: Order) {
    if (busy) return
    setBusy(true)
    try {
      const ok = onUpdateOrder ? await onUpdateOrder(next) : updateOrder(next)
      if (!ok) {
        const err = useWorkspace.getState().storageError
        if (err) toast.error(err)
      }
    } finally {
      setBusy(false)
    }
  }

  async function submitPayment(e: FormEvent) {
    e.preventDefault()
    if (!selected || busy) return
    const amount = Number(payAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a positive payment amount.')
      return
    }
    setBusy(true)
    try {
      const payment: Omit<Payment, 'id'> = {
        date: new Date().toISOString().slice(0, 10),
        amount,
        method: payMethod,
        reference: payRef.trim(),
        note: '',
      }
      const ok = onRecordPayment
        ? await onRecordPayment(selected.id, payment)
        : recordOrderPayment(selected.id, payment)
      if (ok) {
        setPayAmount('')
        setPayRef('')
        toast.success('Payment recorded')
      } else {
        const err = useWorkspace.getState().storageError
        if (err) toast.error(err)
      }
    } finally {
      setBusy(false)
    }
  }

  if (creating) {
    const revisions = draft.revisions ?? []
    return (
      <form className="form-stack" onSubmit={submitNewOrder}>
        <Heading title="Convert quote to production order">
          Creates an immutable production order from {draft.number} · {draft.title}.
        </Heading>
        {revisions.length > 0 && (
          <label className="grid gap-1 text-[13px] font-medium">
            Source revision snapshot
            <select
              aria-label="Source revision"
              className="h-9 rounded-md border border-input bg-white px-2 text-sm"
              value={revisionId}
              onChange={(e) => setRevisionId(e.target.value)}
            >
              <option value="">Latest draft / approved snapshot</option>
              {revisions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} · {r.approval.state} · {formatCurrency(r.computed.total, business.currency)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="two-fields">
          <TextField
            label="Target delivery / install date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <TextField
            label="Customer PO number"
            placeholder="Optional PO reference"
            value={poNumber}
            maxLength={80}
            onChange={(e) => setPoNumber(e.target.value)}
          />
        </div>
        <TextField
          label="Production &amp; delivery notes"
          placeholder="Site access, staged delivery or hardware notes"
          value={notes}
          maxLength={600}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setCreating(false)}>
            Back
          </Button>
          <Button type="submit" disabled={busy}>
            Create order
          </Button>
        </div>
      </form>
    )
  }

  if (selected) {
    const customer = customers.find((c) => c.id === selected.customerId)
    const balances = orderBalance(selected)
    const totalStages = selected.snapshot.items.length * productionStages.length
    const completedStages = selected.snapshot.items.reduce(
      (sum, item) => sum + productionStages.filter((st) => selected.production[item.id]?.[st]).length,
      0,
    )
    return (
      <>
        <div className="flex items-center gap-2 pr-6">
          <Button size="icon-sm" variant="ghost" aria-label="Back to orders" onClick={() => setSelectedId(null)}>
            <ArrowLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">
              {selected.orderNumber} · {selected.title}
            </h2>
            <p className="text-xs text-muted-foreground">
              {customer?.name} · Source {selected.revisionLabel}
              {selected.poNumber && ` · PO ${selected.poNumber}`}
              {selected.dueDate && ` · Due ${selected.dueDate}`}
            </p>
          </div>
          <Badge>{orderStatusNames[selected.status]}</Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border p-3 text-xs">
            <span className="text-muted-foreground">Order value</span>
            <strong className="block text-base tabular-nums">
              {formatCurrency(balances.total, business.currency)}
            </strong>
          </div>
          <div className="rounded-lg border p-3 text-xs">
            <span className="text-muted-foreground">Paid</span>
            <strong className="block text-base text-emerald-700 tabular-nums">
              {formatCurrency(balances.paid, business.currency)}
            </strong>
          </div>
          <div className="rounded-lg border p-3 text-xs">
            <span className="text-muted-foreground">Balance due</span>
            <strong className="block text-base text-primary tabular-nums">
              {formatCurrency(balances.balance, business.currency)}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted p-3 text-xs">
          <label className="flex items-center gap-2 font-medium">
            Order status
            <select
              aria-label="Order status"
              disabled={!perms.canUpdateProduction || busy}
              className="h-8 rounded border border-input bg-white px-2"
              value={selected.status}
              onChange={(e) => saveOrderChange({ ...selected, status: e.target.value as OrderStatus })}
            >
              {orderStatuses.map((s) => (
                <option key={s} value={s}>
                  {orderStatusNames[s]}
                </option>
              ))}
            </select>
          </label>
          {onOpenWorkshop && (
            <Button size="sm" variant="outline" onClick={() => onOpenWorkshop(quoteFromOrder(selected))}>
              <Printer /> Print order sheets &amp; cutting plan
            </Button>
          )}
        </div>

        <section className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <h3 className="flex items-center gap-2 font-semibold">
              <CheckSquare className="size-4 text-primary" /> Workshop fabrication checklist
            </h3>
            <span className="text-xs text-muted-foreground">
              {completedStages} / {totalStages} stages done
            </span>
          </div>
          <div className="divide-y rounded-lg border">
            {selected.snapshot.items.map((item) => {
              const prog = selected.production[item.id] ?? {
                cutting: false,
                machining: false,
                glazing: false,
                qc: false,
              }
              return (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                  <div>
                    <strong className="text-sm">{item.code}</strong> · {item.width} × {item.height} mm · Qty{' '}
                    {item.quantity}
                    {item.location && <span className="ml-2 text-muted-foreground">{item.location}</span>}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {productionStages.map((st: ProductionStage) => (
                      <label key={st} className="flex cursor-pointer items-center gap-1.5 font-medium">
                        <input
                          type="checkbox"
                          disabled={!perms.canUpdateProduction || busy}
                          aria-label={`${item.code} ${productionStageNames[st]}`}
                          checked={prog[st]}
                          onChange={(e) => {
                            const nextProd = {
                              ...selected.production,
                              [item.id]: { ...prog, [st]: e.target.checked },
                            }
                            saveOrderChange({ ...selected, production: nextProd })
                          }}
                        />
                        {productionStageNames[st]}
                      </label>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CreditCard className="size-4 text-primary" /> Payments ({selected.payments.length})
          </h3>
          {selected.payments.length > 0 && (
            <div className="divide-y rounded-lg border text-xs">
              {selected.payments.map((p) => (
                <div key={p.id} className="flex justify-between p-2.5">
                  <span>
                    {p.date} · <span className="uppercase">{p.method}</span>
                    {p.reference ? ` · ${p.reference}` : ''}
                  </span>
                  <strong className="tabular-nums">{formatCurrency(p.amount, business.currency)}</strong>
                </div>
              ))}
            </div>
          )}
          {perms.canEditQuotes && (
            <form
              onSubmit={submitPayment}
              className="flex flex-wrap items-end gap-2 rounded-lg border p-3 text-xs"
            >
              <TextField
                label="Amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="25000"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
              <label className="grid gap-1 font-medium">
                Method
                <select
                  aria-label="Payment method"
                  className="h-9 rounded-md border border-input bg-white px-2"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as Payment['method'])}
                >
                  <option value="bank">Bank transfer</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                </select>
              </label>
              <TextField
                label="Reference"
                placeholder="UTR / Cheque #"
                value={payRef}
                maxLength={80}
                onChange={(e) => setPayRef(e.target.value)}
              />
              <Button type="submit" size="sm" disabled={busy}>
                Record payment
              </Button>
            </form>
          )}
        </section>

        <div className="flex justify-end border-t pt-3">
          <Button onClick={close}>Done</Button>
        </div>
      </>
    )
  }

  return (
    <>
      <Heading title="Production orders">
        Track confirmed jobs from workshop fabrication through installation and balance collection.
      </Heading>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-36 flex-1">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            aria-label="Search orders"
            placeholder="Order #, project, customer or PO"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {perms.canConvertOrder && (
          <Button onClick={() => setCreating(true)}>
            <Plus data-icon="inline-start" /> New order from {draft.number}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Filter orders by status">
        <Button size="sm" variant={stage === 'all' ? 'secondary' : 'ghost'} onClick={() => setStage('all')}>
          All ({orders.length})
        </Button>
        {orderStatuses.map((s) => (
          <Button key={s} size="sm" variant={stage === s ? 'secondary' : 'ghost'} onClick={() => setStage(s)}>
            {orderStatusNames[s]}
          </Button>
        ))}
      </div>
      <div className="min-h-0 divide-y overflow-auto border-y">
        {!filtered.length ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
            <Factory className="size-8 opacity-50" />
            <p>No orders match. Convert an approved quote to start tracking workshop production.</p>
          </div>
        ) : (
          filtered.map((order) => {
            const cust = customers.find((c) => c.id === order.customerId)
            const bal = orderBalance(order)
            return (
              <button key={order.id} type="button" className="quote-entry" onClick={() => setSelectedId(order.id)}>
                <div className="min-w-0 flex-1">
                  <strong>
                    {order.orderNumber} · {order.title}
                  </strong>
                  <small>
                    {cust?.name ?? 'Customer'} · {orderStatusNames[order.status]} · {order.snapshot.items.length}{' '}
                    {order.snapshot.items.length === 1 ? 'design' : 'designs'}
                    {order.dueDate ? ` · Due ${order.dueDate}` : ''}
                  </small>
                </div>
                <span className="shrink-0 text-right font-semibold tabular-nums">
                  {formatCurrency(bal.total, business.currency)}
                  <small>
                    {bal.balance > 0 ? `Due ${formatCurrency(bal.balance, business.currency)}` : 'Paid'}
                  </small>
                </span>
              </button>
            )
          })
        )}
      </div>
      <div className="flex justify-end">
        <Button variant="outline" onClick={close}>
          Done
        </Button>
      </div>
    </>
  )
}
