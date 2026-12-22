import { formatCurrency, type Quote, type priceQuote } from '@shared'
import { useWorkspace } from '@/store'

export function AdjustmentLines({ quote, amounts }: { quote: Quote; amounts: ReturnType<typeof priceQuote> }) {
  const currency = useWorkspace((s) => s.business.currency)
  const { markup, discount, tax } = quote.adjustments
  const fees = quote.extras
  if (!markup && !discount && !tax && !fees?.target && amounts.subtotal === amounts.cost) return null
  const rows = [
    ['Items', amounts.subtotal],
    ...(fees?.waste ? [['Wastage (' + fees.waste + '%)', amounts.waste] as const] : []),
    ...(fees?.labor ? [['Additional labor', fees.labor] as const] : []),
    ...(fees?.transport ? [['Transport', fees.transport] as const] : []),
    ...(fees?.installation ? [['Installation', fees.installation] as const] : []),
    ...(fees?.target != null
      ? [['Target margin (' + fees.target + '%)', amounts.markup] as const]
      : markup
        ? [[`Markup (${markup}%)`, amounts.markup] as const]
        : []),
    ...(discount ? [[`Discount (${discount}%)`, -amounts.discount || 0] as const] : []),
    ...(tax ? [[`Tax (${tax}%)`, amounts.tax] as const] : []),
  ] as const
  return (
    <dl className="mb-2 space-y-1 border-b pb-2 text-xs text-muted-foreground tabular-nums">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-6">
          <dt>{label}</dt>
          <dd>{formatCurrency(value, currency)}</dd>
        </div>
      ))}
    </dl>
  )
}
