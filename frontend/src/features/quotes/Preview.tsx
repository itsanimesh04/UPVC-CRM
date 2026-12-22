import { TriangleAlert } from 'lucide-react'
import { area, dateLabel, type Scope } from '../reports/scope'
import {
  seriesFor,
  stockFor,
  type Book,
  designLabel,
  finishNames,
  formatCurrency,
  getOpenings,
  glassNames,
  handleNames,
  isDoorSystem,
  isHingedSideSystem,
  panelCountFor,
  profileAt,
  profileNames,
  sides,
  type Currency,
  type Customer,
  type Design,
  type Paper,
} from '@shared'
import { WindowDrawing } from '@/features/designer/WindowDrawing'
import { useWorkspace } from '@/store'
import './Preview.css'

function describeSashes(design: Design, book?: Book) {
  const count = panelCountFor(design)
  const groups = new Map<string, number[]>()
  for (let index = 0; index < count; index++) {
    const rails = profileAt(design, index)
    const names = sides.map((side) =>
      book
        ? stockFor(book, design, rails[side], 'sash-' + index + '-' + side).name.replace(/ sash$/i, '')
        : profileNames[rails[side]],
    )
    const spec = names.every((name) => name === names[0])
      ? names[0]
      : sides.map((side, i) => names[i] + ' ' + side).join(', ')
    groups.set(spec, [...(groups.get(spec) ?? []), index + 1])
  }
  if (groups.size === 1) return [...groups.keys()][0] + (count === 1 ? ' sash' : ' sashes')
  return [...groups]
    .map(([spec, positions]) => `${positions.length > 1 ? 'Panels' : 'Panel'} ${positions.join(', ')} · ${spec}`)
    .join(' / ')
}

function systemDescription(design: Design) {
  if (isHingedSideSystem(design.system)) return designLabel(design) + ` · ${design.hinge} hinges`
  if (design.system === 'doubleDoor') return designLabel(design) + ` · ${design.hinge} active leaf`
  return designLabel(design)
}

export function openingDetails(design: Design, book?: Book) {
  const details = []
  if (book) details.push(seriesFor(book, design.system, design.seriesId).name)
  details.push(book ? stockFor(book, design, design.glass, 'glass').name : glassNames[design.glass])
  if (design.system !== 'fixed') {
    const handle = book ? stockFor(book, design, design.handle, 'handle').name : handleNames[design.handle]
    details.push(
      handle + (design.handleFinish ? ' (' + finishNames[design.handleFinish] + ')' : ''),
      describeSashes(design, book),
    )
  }
  return details.join(' · ')
}

function QuotedItem({
  item,
  line,
  incomplete,
  book,
  areaUnit,
  currency,
}: {
  areaUnit: Paper['areaUnit']
  currency: Currency
  book?: Book
  item: Design
  line: { amount: number; unit: number }
  incomplete: boolean
}) {
  return (
    <>
      <tr className={item.layout ? 'quote-assembly' : undefined}>
        <th scope="row" className="text-left font-normal">
          <div className="quote-spec">
            <div className="quote-elevation">
              <WindowDrawing mode="print" design={item} />
            </div>
            <div>
              <p className="mb-1 text-sm font-semibold tracking-tight text-[#10172c]">
                <span className="mr-2 text-[#054afa]">{item.code}</span>
                {item.name || item.location}
              </p>
              {item.name && item.location && <p>{item.location}</p>}
              {item.floor && <p>Floor {item.floor}</p>}
              <p>{item.layout ? designLabel(item) : systemDescription(item)}</p>
              <p className="font-medium text-[#10172c]">
                {item.width} × {item.height} mm · {area([item], areaUnit)}
              </p>
              <p>{finishNames[item.finish]} finish</p>
              {!item.layout && <p>{openingDetails(item, book)}</p>}
            </div>
          </div>
          {item.notes && (
            <p className="mt-2 whitespace-pre-wrap">
              <b>Notes</b> {item.notes}
            </p>
          )}
        </th>
        <td data-label="Qty">{item.quantity}</td>
        <td data-label="Unit price">{incomplete ? '—' : formatCurrency(line.unit, currency)}</td>
        <td data-label="Amount" className="font-semibold">
          {formatCurrency(line.amount, currency)}
          {incomplete && <span className="block text-xs font-medium text-amber-800">Partial</span>}
        </td>
      </tr>
      {item.layout &&
        getOpenings(item).map(({ id, width, height, design }, index) => (
          <tr key={id} className="quote-opening">
            <td colSpan={4}>
              <div className="opening-spec">
                <strong>A{index + 1}</strong>
                <span>
                  {width} × {height} mm
                </span>
                <div>
                  <p className="font-medium text-[#10172c]">{systemDescription(design)}</p>
                  <p>{openingDetails(design, book)}</p>
                </div>
              </div>
            </td>
          </tr>
        ))}
    </>
  )
}

export function Quotation({ scope, customer }: { scope: Scope; customer: Customer }) {
  const { mode, business } = useWorkspace()
  const isDemo = mode === 'demo'
  const currency = business.currency
  const { quote, paper, amounts, prices } = scope
  const { total, missing } = amounts
  const adjusted = Object.values(quote.adjustments).some(Boolean) || amounts.selling !== amounts.subtotal
  const quantities = { window: 0, door: 0, 'compound item': 0 }
  for (const item of quote.items) {
    const kind = item.layout ? 'compound item' : isDoorSystem(item.system) ? 'door' : 'window'
    quantities[kind] += item.quantity
  }
  const counts = Object.entries(quantities)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${kind}${n === 1 ? '' : 's'}`)
    .join(' · ')
  const windowsOnly = quantities.door === 0 && quantities['compound item'] === 0
  return (
    <>
      <header className="report-letterhead">
        <div>
          {paper.logo ? (
            <img className="report-logo" alt="Company logo" src={paper.logo} />
          ) : (
            <div className="mb-2 flex items-center gap-2 text-[28px] font-bold tracking-[-0.05em]">
              <img src="/sill.svg" width="32" height="32" alt="" /> Sill
            </div>
          )}
          <p className="font-semibold">{paper.company}</p>
          <p className="text-[#52617a]">{paper.contact}</p>
          {!isDemo && business.gstin && <p className="text-xs text-[#52617a]">Tax ID · {business.gstin}</p>}
          {!isDemo && business.address && <p className="text-xs text-[#52617a]">{business.address}</p>}
        </div>
        <div className="text-right">
          <p className="quote-caption text-[#054afa]">{isDemo ? 'Demo quotation' : 'Quotation'}</p>
          <p className="my-1 text-xl font-semibold tracking-tight">{quote.number}</p>
          <p>
            Issued <time dateTime={quote.date}>{dateLabel(quote.date)}</time>
          </p>
          <p className="text-[#52617a]">Valid until {dateLabel(quote.date, paper.validity)}</p>
        </div>
      </header>
      <section className="my-6 break-inside-avoid">
        <h1 className="mb-4 text-[26px] leading-tight font-semibold tracking-[-0.045em]">{quote.title}</h1>
        <p className="quote-caption mb-1 text-[#58657a]">Prepared for</p>
        <address className="quote-customer not-italic">
          <div>
            <p className="text-base font-semibold">{customer.name}</p>
            <p className="whitespace-pre-wrap text-[#45516a]">{customer.address}</p>
            {paper.site && (
              <p>
                <b>Site</b> · {paper.site}
              </p>
            )}
          </div>
          <div>
            <p>{customer.phone}</p>
            <p>{customer.email}</p>
          </div>
        </address>
      </section>

      {missing.length > 0 && (
        <aside className="mb-6 flex break-inside-avoid gap-3 border-l-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
          <TriangleAlert size={17} className="mt-0.5 shrink-0" aria-hidden />
          <div>
            <strong>Incomplete pricing</strong>
            <p>This draft has unpriced components. Amounts are provisional.</p>
          </div>
        </aside>
      )}

      <table className="quote-lines" aria-label={windowsOnly ? 'Quoted windows' : 'Quoted items'}>
        <thead>
          <tr>
            <th scope="col" className="text-left">
              Item specification
            </th>
            <th scope="col" className="w-[8%] text-right">
              Qty
            </th>
            <th scope="col" className="w-[17%] text-right">
              Unit price
            </th>
            <th scope="col" className="w-[18%] text-right">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {quote.items.map((item, i) => (
            <QuotedItem
              areaUnit={paper.areaUnit}
              currency={currency}
              book={quote.book}
              key={item.id}
              item={item}
              line={prices[i]}
              incomplete={!!missing.length}
            />
          ))}
        </tbody>
      </table>

      <section className="flex flex-wrap items-start justify-between gap-3 border-t border-[#10172c] pt-5 break-inside-avoid">
        <div className="font-medium">
          <p>{counts}</p>
          <p className="text-[#52617a]">Total area · {area(quote.items, paper.areaUnit)}</p>
        </div>
        <div className="ml-auto text-right">
          {(amounts.discount > 0 || amounts.tax > 0) && (
            <div className="mb-2 grid gap-1 text-sm">
              <p>Subtotal · {formatCurrency(amounts.selling, currency)}</p>
              {amounts.discount > 0 && (
                <p>
                  Discount ({quote.adjustments.discount}%) · {formatCurrency(-amounts.discount, currency)}
                </p>
              )}
              {amounts.tax > 0 && (
                <p>
                  Tax ({quote.adjustments.tax}%) · {formatCurrency(amounts.tax, currency)}
                </p>
              )}
            </div>
          )}
          <p className="quote-caption">
            {missing.length
              ? 'Partial total'
              : isDemo
                ? adjusted
                  ? 'Sample total'
                  : 'Sample subtotal'
                : adjusted
                  ? 'Quotation total'
                  : 'Subtotal'}
          </p>
          <p className="text-[25px] font-semibold tracking-tight text-[#054afa]">
            {formatCurrency(total, currency)}
          </p>
          <p className="text-xs text-[#45516a]">
            {missing.length > 0 && 'Known rates only · '}
            {currency} ·{' '}
            {quote.adjustments.tax ? (isDemo ? 'Sample tax included' : 'Tax included') : 'Taxes excluded'}
          </p>
        </div>
      </section>
      <section className="report-terms">
        <div>
          <h2 className="quote-caption mb-2">Payment &amp; terms</h2>
          <p className="whitespace-pre-wrap">{paper.terms || 'To be agreed'}</p>
        </div>
        <div className="report-signature">{paper.signer || paper.company} · Authorized signature</div>
      </section>
      <footer className="quote-disclaimer">
        <span>
          {isDemo ? 'Demo quotation' : paper.company} · {quote.number}
        </span>
        <span>
          {isDemo
            ? 'Sample rates only. Not valid for orders.'
            : `Valid for ${paper.validity} days from issue date.`}
        </span>
      </footer>
    </>
  )
}
