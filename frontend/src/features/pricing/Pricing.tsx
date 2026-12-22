import { useState, type ChangeEvent, type FocusEvent, type FormEvent } from 'react'
import { Download, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Heading } from '@/components/controls'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  currencyConfig,
  describePart,
  defaultAdjustments,
  defaultRates,
  catalog,
  defaultExtras,
  formatCurrency,
  groupMaterials,
  priceItem,
  priceQuote,
  rateGroups,
  extrasSchema,
  snapshot,
  quoteSchema,
  type Extras,
  designLabel,
  type Design,
  type Line,
  type Quote,
  type Rates,
} from '@shared'
import { Pick } from '../catalog/UI'
import { useWorkspace } from '@/store'
import { adjustmentKeys, adjustmentNames, parsePricing, pricingFields } from './fields'
import { combinedMaterials, materialsCsv } from './materials'

type OpenPricing = { onPricing: () => void }
type Close = { onClose: () => void }

const numericColumn = 'hidden @xl:table-cell pl-3 text-right whitespace-nowrap'

type MaterialTableProps = {
  caption: string
  lines: Line[]
  total: number
  totalLabel: string
  missing: string[]
  rates: Rates
}

function MaterialTable({ caption, lines, rates, missing, total, totalLabel }: MaterialTableProps) {
  const book = useWorkspace((s) => s.draft.book)
  const currency = useWorkspace((s) => s.business.currency)
  return (
    <>
      {missing.length > 0 && (
        <p role="status" className="mb-4 text-[13px] text-destructive">
          This total excludes {missing.map((id) => describePart(book, id).name).join(', ')}. Edit rates to complete
          the price.
        </p>
      )}
      <table className="w-full text-left text-[13px] tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-xs text-muted-foreground">
          <tr className="[&>th]:pb-3 [&>th]:font-medium">
            <th scope="col" className="pl-3">
              Material
            </th>
            <th scope="col" className={numericColumn}>
              Quantity
            </th>
            <th scope="col" className={numericColumn}>
              Rate
            </th>
            <th scope="col" className="pr-3 text-right">
              Amount
            </th>
          </tr>
        </thead>
        {groupMaterials(lines, book).map(({ category, entries, subtotal, incomplete }) => (
          <tbody key={category}>
            <tr className="bg-muted font-semibold">
              <th scope="rowgroup" className="rounded-l-md py-2 pl-3 font-semibold">
                {category}
              </th>
              <td colSpan={2} className={numericColumn} />
              <td className="rounded-r-md pr-3 text-right">
                {incomplete && <span className="block text-xs font-medium text-destructive">Partial</span>}
                {formatCurrency(subtotal, currency)}
              </td>
            </tr>
            {entries.map(({ rateId, source, quantity, amount, detail, weight, pieces }) => {
              const { name, unit, code } = describePart(book, rateId)
              const rate = rates[rateId]
              return (
                <tr key={rateId + source} className="border-b last:border-0">
                  <th scope="row" className="py-3 pl-3 font-medium">
                    {name} <span className="ml-1 text-xs font-normal text-muted-foreground">{code}</span>
                    {(pieces && unit !== 'pc') || weight ? (
                      <small className="block text-xs text-primary">
                        {[
                          pieces && unit !== 'pc' && pieces + (pieces === 1 ? ' pc' : ' pcs'),
                          weight && weight + ' kg',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    ) : null}
                    <div className="mt-0.5 wrap-anywhere text-xs font-normal text-muted-foreground">
                      {source}
                      {detail && ' · ' + detail}
                    </div>
                    <div className="mt-1 text-xs font-normal @xl:hidden">
                      {quantity} {unit}
                      {rate !== null && ` × ${formatCurrency(rate, currency)}`}
                    </div>
                  </th>
                  <td className={numericColumn}>
                    {quantity} {unit}
                  </td>
                  <td className={numericColumn}>{rate === null ? '—' : formatCurrency(rate, currency)}</td>
                  <td className="px-3 text-right font-medium whitespace-nowrap">
                    {amount === null ? (
                      <span className="text-destructive">Missing</span>
                    ) : (
                      formatCurrency(amount, currency)
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        ))}
        <tfoot className="border-t text-sm font-semibold @sm:text-base">
          <tr>
            <th scope="row" className="py-4 pl-3 font-semibold">
              {totalLabel}
            </th>
            <td colSpan={2} className={numericColumn} />
            <td className="pr-3 text-right">{formatCurrency(total, currency)}</td>
          </tr>
        </tfoot>
      </table>
    </>
  )
}

export function Materials({ design, onPricing }: OpenPricing & { design: Design }) {
  const { rates, book } = useWorkspace((s) => s.draft)
  const currency = useWorkspace((s) => s.business.currency)
  const { lines, total, missing } = priceItem(design, rates, book)
  const [query, search] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const categories = groupMaterials(lines, book).map((g) => ({ category: g.category, count: g.entries.length }))
  const filtered = lines.filter((line) => {
    const part = describePart(book, line.rateId)
    if (selectedCategory && part.category !== selectedCategory) return false
    return [part.code, part.name, line.detail, line.source]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  })
  return (
    <section
      className="@container min-h-0 min-w-0 flex-1 overflow-auto bg-background"
      aria-label="Bill of materials"
    >
      <div className="mx-auto max-w-4xl px-4 py-5 @lg:px-7 @lg:py-6">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">
              {design.code}
              {design.location && ` · ${design.location}`}
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {design.quantity} × {designLabel(design)} · {design.width} × {design.height} mm
            </p>
            {design.layout && (
              <p className="mt-1 text-xs text-muted-foreground">
                {design.shop?.shared ? 'Shared dividers · one outer assembly' : 'Separate frames per opening'}
              </p>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={onPricing}>
            <SlidersHorizontal data-icon="inline-start" /> Edit rates
          </Button>
        </header>
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Material categories">
          <Button
            size="sm"
            variant={selectedCategory === '' ? 'secondary' : 'ghost'}
            aria-pressed={selectedCategory === ''}
            onClick={() => setSelectedCategory('')}
          >
            All ({lines.length})
          </Button>
          {categories.map((c) => (
            <Button
              key={c.category}
              size="sm"
              variant={selectedCategory === c.category ? 'secondary' : 'ghost'}
              aria-pressed={selectedCategory === c.category}
              onClick={() => setSelectedCategory(c.category)}
            >
              {c.category} ({c.count})
            </Button>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Input
            className="min-w-32 flex-1"
            type="search"
            aria-label="Find material"
            placeholder="Part code, opening or cut"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {filtered.length} of {lines.length} lines
          </p>
        </div>
        <MaterialTable
          caption={'Sample material costs for ' + design.code}
          lines={filtered}
          rates={rates}
          missing={missing}
          total={total}
          totalLabel={
            missing.length ? 'Partial total' : query || selectedCategory ? 'Item total · all lines' : 'Item total'
          }
        />
        <p className="px-3 text-xs leading-relaxed text-muted-foreground">
          Sample {currency} costs before quote adjustments. Cuts are per item. Quantities round to four decimal places
          and cents/paise before multiplying by the item count.
        </p>
      </div>
    </section>
  )
}

function downloadMaterials(quote: Quote) {
  const file = new Blob(['\uFEFF', materialsCsv(quote)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = quote.number + '-materials.csv'
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function QuoteMaterials({ onPricing }: OpenPricing) {
  const quote = useWorkspace((state) => state.draft)
  const currency = useWorkspace((state) => state.business.currency)
  const lines = combinedMaterials(quote)
  const { subtotal, missing } = priceQuote(quote)
  const count = quote.items.reduce((sum, item) => sum + item.quantity, 0)
  return (
    <>
      <Heading title="Quote materials">
        {quote.number} · {count} {count === 1 ? 'item' : 'items'} · {lines.length} materials. Sample costs in{' '}
        {currency} before markup, discount and tax.
      </Heading>
      <div className="@container min-h-0 overflow-auto overscroll-contain">
        <MaterialTable
          caption={'Combined materials for ' + quote.number}
          lines={lines}
          rates={quote.rates}
          missing={missing}
          total={subtotal}
          totalLabel={missing.length ? 'Partial subtotal' : 'Material subtotal'}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground sm:max-w-48">
          The CSV lists every cut and material by item code.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onPricing}>
            <SlidersHorizontal data-icon="inline-start" /> Edit rates
          </Button>
          <Button onClick={() => downloadMaterials(quote)}>
            <Download data-icon="inline-start" /> Export CSV
          </Button>
        </div>
      </div>
    </>
  )
}

const fees = {
  waste: 'Wastage (%)',
  labor: 'Additional labor (₹)',
  transport: 'Transport (₹)',
  installation: 'Installation (₹)',
  target: 'Target margin (%)',
}

function groupsFor(book: Quote['book']) {
  return rateGroups.map(({ category, ids }) => ({
    category,
    ids:
      book?.definitions.parts.filter((p) => describePart(book, p.id).category === category).map((p) => p.id) ??
      ids,
  }))
}

export function RateEditor({ onClose }: Close) {
  const draft = useWorkspace((state) => state.draft)
  const currency = useWorkspace((state) => state.business.currency)
  const symbol = currencyConfig[currency].symbol.trim()
  const editQuote = useWorkspace((state) => state.editQuote)
  const [fields, setFields] = useState(() => pricingFields(draft.rates, draft.adjustments))
  const master = useWorkspace((s) => s.master)
  const [list, setList] = useState(master.lists.find((l) => l.id === draft.book?.listId)?.id ?? master.defaultList)
  const [query, search] = useState('')
  // Keep each initially missing row mounted while its replacement rate is typed.
  const [unpriced, onlyMissing] = useState<Set<string> | null>(null)
  const [book, setBook] = useState(draft.book)
  const [feesText, setFees] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(draft.extras ?? defaultExtras).map(([k, v]) => [k, String(v ?? '')])),
  )
  const [margin, setMargin] = useState(draft.extras?.target != null)
  const { data, error: fieldError } = parsePricing(margin ? { ...fields, markup: '0' } : fields, book)
  const extra = extrasSchema.safeParse(
    Object.fromEntries(
      Object.keys(fees).map((k) => {
        const value = feesText[k].trim()
        return [
          k,
          k === 'target' && !margin
            ? null
            : !value
              ? 0
              : /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)
                ? Number(value)
                : NaN,
        ]
      }),
    ),
  )
  const id = extra.error?.issues[0].path[0] as keyof Extras
  const checked =
    extra.success && data ? quoteSchema.safeParse({ ...draft, ...data, extras: extra.data, book }) : undefined
  const error =
    fieldError ??
    (id
      ? {
          id,
          message:
            fees[id] +
            ' must be 0–' +
            (id === 'waste' ? 100 : id === 'target' ? 95 : '1,00,00,000') +
            ' with up to two decimals.',
        }
      : checked?.error
        ? { id: 'list', message: checked.error.issues[0].message }
        : null)
  const preview = checked?.success ? priceQuote(checked.data) : null
  const needle = query.trim().toLowerCase()
  const sections = groupsFor(book)
    .map((group) => ({
      ...group,
      ids: group.ids.filter((id) => {
        const part = describePart(book, id)
        return (
          error?.id === id ||
          ((!unpriced || unpriced.has(id)) &&
            [part.code, part.name, part.category].join(' ').toLowerCase().includes(needle))
        )
      }),
    }))
    .filter((group) => group.ids.length)
  const feeLabels: Record<keyof Extras, string> = {
    waste: 'Wastage (%)',
    labor: `Additional labor (${symbol})`,
    transport: `Transport (${symbol})`,
    installation: `Installation (${symbol})`,
    target: 'Target margin (%)',
  }
  const fee = (key: keyof Extras) => (
    <div key={key}>
      <label htmlFor={'cost-' + key} className="mb-1 block text-xs font-medium">
        {feeLabels[key]}
      </label>
      <Input
        id={'cost-' + key}
        name={key}
        inputMode="decimal"
        value={feesText[key]}
        aria-invalid={error?.id === key}
        className="text-right"
        onChange={(e) => setFees({ ...feesText, [key]: e.target.value })}
      />
    </div>
  )

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (error) {
      const input = event.currentTarget.elements.namedItem(error.id)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }
    if (!checked?.success) return
    editQuote(checked.data)
    onClose()
  }

  function inputProps(id: string) {
    return {
      id: 'rate-' + id,
      name: id,
      value: fields[id],
      'aria-invalid': error?.id === id,
      inputMode: 'decimal' as const,
      className: 'text-right tabular-nums',
      onFocus: (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select(),
      onChange: (event: ChangeEvent<HTMLInputElement>) => setFields({ ...fields, [id]: event.target.value }),
    }
  }

  return (
    <>
      <Heading title="Pricing">
        Sample rates in {currency} for {draft.number} only. Clear a rate to mark it missing. Enter 0 for no charge.
      </Heading>
      <form onSubmit={apply} className="flex min-h-0 flex-col gap-4">
        <div className="min-h-0 max-h-[68dvh] overflow-y-auto overscroll-contain border-y pr-2">
          <div className="flex items-end gap-2 pt-3">
            <div className="min-w-0 flex-1">
              <Pick
                label="Master price list"
                value={list}
                options={master.lists.map((l) => [l.id, l.name])}
                onChange={setList}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const snap = snapshot(master, list)
                setBook(snap.book)
                search('')
                onlyMissing(null)
                setFields({
                  ...fields,
                  ...pricingFields(snap.rates, { markup: 0, discount: 0, tax: 0 }),
                  markup: fields.markup,
                  tax: fields.tax,
                  discount: fields.discount,
                })
              }}
            >
              Load list
            </Button>
          </div>
          <p className="shop-note mt-2">
            Using {book ? book.listName + ' · catalog revision ' + book.definitions.revision : 'legacy rates'}.
            Loading replaces this draft’s components and rates on Apply.
          </p>
          <fieldset className="my-4 min-w-0">
            <legend className="mb-2 text-sm font-semibold">Job costs</legend>
            <div className="shop-form">
              {fee('waste')}
              {fee('labor')}
              {fee('transport')}
              {fee('installation')}
            </div>
            <p className="shop-note mt-2">
              Wastage applies to materials. Labor, transport and installation are fixed per quote.
            </p>
          </fieldset>
          <fieldset className="my-4 min-w-0">
            <legend className="text-sm font-semibold">Quote adjustments</legend>
            <label className="my-2 flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={margin} onChange={(e) => setMargin(e.target.checked)} />
              Use target margin instead of markup
            </label>
            <p className="shop-note">
              Set the selling price before discount and tax. Target margin is capped at 95%.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-4">
              {adjustmentKeys.map((id) =>
                margin && id === 'markup' ? (
                  fee('target')
                ) : (
                  <div key={id} className="min-w-0">
                    <label className="mb-1 block text-xs font-medium" htmlFor={'rate-' + id}>
                      {adjustmentNames[id]} (%)
                    </label>
                    <Input {...inputProps(id)} placeholder="0" />
                    <p className="mt-1 text-right text-xs wrap-anywhere text-muted-foreground tabular-nums">
                      {preview ? (id === 'discount' && preview[id] ? '−' : '') + formatCurrency(preview[id], currency) : '—'}
                    </p>
                  </div>
                ),
              )}
            </div>
          </fieldset>
          <div className="mb-3 flex items-center gap-3 border-t pt-4">
            <Input
              type="search"
              className="min-w-0 flex-1"
              aria-label="Search rates"
              placeholder="Name, code or category"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={!!unpriced}
                onChange={(e) =>
                  onlyMissing(
                    e.target.checked ? new Set(Object.keys(fields).filter((key) => !fields[key].trim())) : null,
                  )
                }
              />
              Missing only
            </label>
          </div>
          {!sections.length && <p className="shop-note pb-4">No matching rates.</p>}
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Material rates in {currency}</caption>
            {sections.map(({ category, ids }) => (
              <tbody key={category}>
                <tr className="bg-muted">
                  <th scope="rowgroup" colSpan={3} className="px-3 py-2 font-semibold">
                    {category}
                  </th>
                </tr>
                {ids.map((id) => (
                  <tr key={id} data-invalid={error?.id === id || undefined} className="border-b last:border-0">
                    <th className="py-2 pl-3 font-medium" scope="row">
                      <label htmlFor={`rate-${id}`}>{describePart(book, id).name}</label>
                      <small className="block text-muted-foreground">{describePart(book, id).code}</small>
                    </th>
                    <td className="px-2 text-right text-xs whitespace-nowrap text-muted-foreground">
                      {symbol}/{describePart(book, id).unit}
                    </td>
                    <td className="w-28 py-2 pr-1 sm:w-32">
                      <Input
                        {...inputProps(id)}
                        aria-label={describePart(book, id).name + ' rate'}
                        placeholder="Missing"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        {error && (
          <p role="alert" className="text-[13px] text-destructive">
            {error.message}
          </p>
        )}
        {preview && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span className="text-[13px] text-muted-foreground">
              Cost {formatCurrency(preview.cost, currency)} · Profit{' '}
              {preview.profit === null ? 'pending' : formatCurrency(preview.profit, currency)}
              {preview.missing.length > 0 && (
                <span className="ml-2 text-destructive">
                  {preview.missing.length} missing {preview.missing.length === 1 ? 'rate' : 'rates'}
                </span>
              )}
            </span>
            <strong className="flex flex-wrap items-baseline gap-x-2 font-medium">
              {preview.missing.length ? 'Partial total' : 'Quote total'}
              <span className="text-lg font-semibold text-primary">{formatCurrency(preview.total, currency)}</span>
            </strong>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="col-span-2 sm:mr-auto"
            onClick={() => {
              const reset = { ...draft.rates, ...defaultRates }
              for (const p of draft.book?.definitions.parts ?? [])
                if (p.priceBy && p.priceBy !== catalog[p.slot].unit) reset[p.id] = draft.rates[p.id]
              setFields(pricingFields(reset, defaultAdjustments))
              setFees({ waste: '0', labor: '0', installation: '0', transport: '0', target: '' })
              search('')
              onlyMissing(null)
              setMargin(false)
              setBook(draft.book)
            }}
          >
            <RotateCcw data-icon="inline-start" /> Reset sample rates
          </Button>
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Apply rates</Button>
        </div>
      </form>
    </>
  )
}

export function MissingRates({ onClose, onPricing, onSave }: Close & OpenPricing & { onSave: () => void }) {
  const draft = useWorkspace((state) => state.draft)
  const currency = useWorkspace((state) => state.business.currency)
  const { missing, total } = priceQuote(draft)
  return (
    <>
      <Heading title="Missing rates">
        The partial total of {formatCurrency(total, currency)} excludes the materials below. Add their rates or save
        an incomplete draft.
      </Heading>
      <dl className="min-h-0 divide-y overflow-y-auto rounded-lg border px-4 text-[13px]">
        {groupsFor(draft.book).map(({ category, ids }) => {
          const names = ids
            .filter((id) => missing.includes(id))
            .map((id) => {
              const p = describePart(draft.book, id)
              return p.code + ' · ' + p.name
            })
          return names.length ? (
            <div key={category} className="flex flex-wrap justify-between gap-2 py-3">
              <dt className="font-semibold">{category}</dt>
              <dd>{names.join(', ')}</dd>
            </div>
          ) : null
        })}
      </dl>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} className="sm:mr-auto">
          Cancel
        </Button>
        <Button variant="outline" onClick={onSave}>
          Save anyway
        </Button>
        <Button onClick={onPricing}>Open pricing</Button>
      </div>
    </>
  )
}
