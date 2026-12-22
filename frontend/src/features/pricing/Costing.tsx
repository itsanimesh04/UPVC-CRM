import { Button } from '@/components/ui/button'
import { Heading } from '@/components/controls'
import { formatCurrency, defaultExtras, priceQuote, type Currency, type Quote } from '@shared'
import { useWorkspace } from '@/store'

function Rows({ entries, currency = 'INR' }: { entries: [string, number | null, boolean?][]; currency?: Currency }) {
  return (
    <dl>
      {entries.map(([label, n, emph]) => (
        <div key={label} className={emph ? 'emph' : ''}>
          <dt>{label}</dt>
          <dd>{n === null ? 'Pending' : formatCurrency(n, currency)}</dd>
        </div>
      ))}
    </dl>
  )
}
export function CostSummary({
  quote,
  amounts,
  fees,
  currency,
}: {
  quote: Quote
  amounts?: ReturnType<typeof priceQuote>
  fees?: Pick<typeof defaultExtras, 'labor' | 'transport' | 'installation'>
  currency?: Currency
}) {
  const storeCurrency = useWorkspace((s) => s.business.currency)
  const activeCurrency = currency ?? storeCurrency
  const a = amounts ?? priceQuote(quote)
  const e = { ...(quote.extras ?? defaultExtras), ...fees }
  return (
    <div className="cost-review">
      <section>
        <h3>Manufacturing &amp; delivery</h3>
        <Rows
          currency={activeCurrency}
          entries={[
            ['Materials', a.materials],
            ['Finish & assembly', a.fabrication],
            ['Wastage (' + e.waste + '%)', a.waste],
            ['Additional labor', e.labor],
            ['Transport', e.transport],
            ['Installation', e.installation],
            ['Total cost', a.cost, true],
          ]}
        />
      </section>
      <section>
        <h3>Customer price</h3>
        <Rows
          currency={activeCurrency}
          entries={[
            ['Total cost', a.cost],
            [
              e.target === null
                ? 'Markup (' + quote.adjustments.markup + '%)'
                : 'Target margin (' + e.target + '%)',
              a.markup,
            ],
            ['Discount', a.discount ? -a.discount : 0],
            ['Sales before tax', a.net],
            ['Tax', a.tax],
            ['Quotation total', a.total, true],
          ]}
        />
        <div className="profit">
          <span>Profit</span>
          <span>{a.profit === null ? 'Pending' : formatCurrency(a.profit, activeCurrency)}</span>
        </div>
        <p className="shop-note">
          Actual margin · {a.margin === null ? '—' : a.margin + '%'} after discount, excluding tax
        </p>
      </section>
    </div>
  )
}
export function Costing({ pricing, close }: { pricing(): void; close(): void }) {
  const quote = useWorkspace((s) => s.draft)
  const currency = useWorkspace((s) => s.business.currency)
  const amounts = priceQuote(quote)
  return (
    <>
      <Heading title="Cost analysis">
        {quote.number} · Internal estimate in {currency}. Customers see selling prices, discounts and tax.
      </Heading>
      {amounts.missing.length > 0 && (
        <p role="alert" className="text-sm text-amber-800">
          Partial costs · {amounts.missing.length} missing {amounts.missing.length === 1 ? 'rate' : 'rates'}.
          Complete pricing to calculate profit.
        </p>
      )}
      <CostSummary quote={quote} amounts={amounts} currency={currency} />
      <div className="shop-footer">
        <span>
          {quote.book?.listName ?? 'Legacy sample rates'} · {quote.items.length}{' '}
          {quote.items.length === 1 ? 'design' : 'designs'}
        </span>
        <Button variant="outline" onClick={close}>
          Close
        </Button>
        <Button onClick={pricing}>Edit pricing</Button>
      </div>
    </>
  )
}
