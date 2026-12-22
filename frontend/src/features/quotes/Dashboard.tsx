import Decimal from 'decimal.js'
import { ArrowRight, CheckCircle2, ClipboardList, Factory, FileText, Layers, Plus } from 'lucide-react'
import { Heading } from '@/components/controls'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatCurrency, orderBalance, orderStatusNames, priceQuote } from '@shared'
import { area, unitCount } from '@/features/reports/scope'
import { useWorkspace } from '@/store'

export function Dashboard({
  onOpenQuote,
  onNewQuote,
  onOpenOrders,
  onOpenRevisions,
  close,
}: {
  onOpenQuote: (id: string) => void
  onNewQuote: () => void
  onOpenOrders: () => void
  onOpenRevisions: (quoteId: string) => void
  close: () => void
}) {
  const { quotes, orders, customers, business } = useWorkspace()
  const currency = business.currency

  const quoteStats = quotes.map((q) => ({ quote: q, pricing: priceQuote(q) }))
  const active = quoteStats.filter((x) => x.quote.status === 'draft' || x.quote.status === 'quoted')
  const won = quoteStats.filter((x) => x.quote.status === 'won')
  const activeTotal = Decimal.sum(0, ...active.map((x) => x.pricing.total)).toNumber()
  const wonTotal = Decimal.sum(0, ...won.map((x) => x.pricing.total)).toNumber()

  const pendingRevisions = quotes.flatMap((q) =>
    (q.revisions ?? []).filter((r) => r.approval.state === 'pending').map((r) => ({ quote: q, revision: r })),
  )

  const activeOrders = orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled')
  const orderBalanceDue = Decimal.sum(0, ...activeOrders.map((o) => orderBalance(o).balance)).toNumber()
  const allItems = quotes.flatMap((q) => q.items)

  return (
    <>
      <Heading title="Workshop &amp; pipeline overview">
        {business.company} · {quotes.length} quotes · {orders.length} production orders · {customers.length}{' '}
        customers.
      </Heading>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border p-3">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <FileText className="size-3.5 text-primary" /> Active pipeline
          </span>
          <strong className="mt-1 block text-lg font-semibold tabular-nums">
            {formatCurrency(activeTotal, currency)}
          </strong>
          <small className="text-xs text-muted-foreground">
            {active.length} active {active.length === 1 ? 'quote' : 'quotes'}
          </small>
        </div>

        <div className="rounded-lg border p-3">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5 text-emerald-600" /> Won value
          </span>
          <strong className="mt-1 block text-lg font-semibold tabular-nums">
            {formatCurrency(wonTotal, currency)}
          </strong>
          <small className="text-xs text-muted-foreground">
            {won.length} won {won.length === 1 ? 'quote' : 'quotes'}
          </small>
        </div>

        <div className="rounded-lg border p-3">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Factory className="size-3.5 text-primary" /> Open orders
          </span>
          <strong className="mt-1 block text-lg font-semibold tabular-nums">{activeOrders.length}</strong>
          <small className="text-xs text-muted-foreground">
            Balance due {formatCurrency(orderBalanceDue, currency)}
          </small>
        </div>

        <div className="rounded-lg border p-3">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Layers className="size-3.5 text-primary" /> Quoted volume
          </span>
          <strong className="mt-1 block text-lg font-semibold tabular-nums">{unitCount(allItems)} units</strong>
          <small className="text-xs text-muted-foreground">{area(allItems, business.areaUnit)}</small>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <ClipboardList className="size-4 text-primary" /> Awaiting approval ({pendingRevisions.length})
            </h3>
          </div>
          {!pendingRevisions.length ? (
            <p className="py-3 text-xs text-muted-foreground">No revisions waiting for sign-off.</p>
          ) : (
            <div className="divide-y text-xs">
              {pendingRevisions.slice(0, 5).map(({ quote, revision }) => (
                <button
                  key={revision.id}
                  type="button"
                  className="flex w-full items-center justify-between py-2 text-left hover:text-primary"
                  onClick={() => onOpenRevisions(quote.id)}
                >
                  <span>
                    <b>{quote.number}</b> · {revision.label} · {quote.title}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(revision.computed.total, currency)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Factory className="size-4 text-primary" /> Production orders ({orders.length})
            </h3>
            <button
              type="button"
              className="text-xs font-medium text-primary hover:underline"
              onClick={onOpenOrders}
            >
              View all <ArrowRight className="inline size-3" />
            </button>
          </div>
          {!orders.length ? (
            <p className="py-3 text-xs text-muted-foreground">No active workshop orders yet.</p>
          ) : (
            <div className="divide-y text-xs">
              {orders.slice(0, 5).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="flex w-full items-center justify-between py-2 text-left hover:text-primary"
                  onClick={onOpenOrders}
                >
                  <span>
                    <b>{o.orderNumber}</b> · {o.title}
                  </span>
                  <Badge variant="outline">{orderStatusNames[o.status]}</Badge>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Recent quotes</h3>
        <div className="divide-y rounded-lg border text-xs">
          {quoteStats.slice(0, 5).map(({ quote, pricing }) => {
            const cust = customers.find((c) => c.id === quote.customerId)
            return (
              <button
                key={quote.id}
                type="button"
                className="flex w-full items-center justify-between p-2.5 text-left hover:bg-muted"
                onClick={() => onOpenQuote(quote.id)}
              >
                <div>
                  <strong className="text-sm">
                    {quote.number} · {quote.title}
                  </strong>
                  <span className="block text-muted-foreground">
                    {cust?.name} · {unitCount(quote.items)} units · {area(quote.items, business.areaUnit)}
                  </span>
                </div>
                <div className="text-right">
                  <strong className="block text-sm tabular-nums">{formatCurrency(pricing.total, currency)}</strong>
                  <Badge variant="secondary">{quote.status}</Badge>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <div className="flex flex-wrap justify-between gap-2 border-t pt-3">
        <Button variant="outline" onClick={onNewQuote}>
          <Plus /> New quote
        </Button>
        <Button onClick={close}>Done</Button>
      </div>
    </>
  )
}
