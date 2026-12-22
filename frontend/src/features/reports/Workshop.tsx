import { QRCodeSVG } from 'qrcode.react'
import {
  designLabel,
  finishNames,
  getOpenings,
  isSliderSystem,
  panelBoxes,
  taskKeys,
  type Customer,
  type CuttingOptions,
  type Design,
  type Quote,
} from '@shared'
import { useWorkspace } from '@/store'
import { OpeningPlan, panelDirection, WindowDrawing } from '../designer/WindowDrawing'
import { openingDetails } from '../quotes/Preview'
import { Analysis, CuttingPlanView, Production, PurchaseList } from './MaterialsReports'
import { area, dateLabel, dims, labelUnits, sizeOf, tasks, unitCount, type Report, type Scope } from './scope'

function room(item: Design) {
  return [item.floor && 'Floor ' + item.floor, item.location || 'Room unassigned'].filter(Boolean).join(' · ')
}
function schedule(items: Design[]) {
  const groups = new Map<string, Design[]>()
  for (const item of items) {
    const key = room(item)
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
}
function Elevations({ scope }: { scope: Scope }) {
  const { quote, paper } = scope
  return (
    <>
      {schedule(quote.items).flatMap(([roomName, items]) =>
        items.map((item) => (
          <section key={item.id} className="drawing-page">
            <div className="break-inside-avoid">
              <h2>
                <span className="float-right text-xs font-medium text-slate-600">{quote.number}</span>
                {item.code} · {roomName}
                {item.name && ' · ' + item.name}
              </h2>
              <p>
                {designLabel(item)} · {dims(item.width, item.height)} · {finishNames[item.finish]} · Qty{' '}
                {item.quantity} · {area([item], paper.areaUnit)}
              </p>
              <div className="drawing-print">
                <WindowDrawing mode="print" design={item} />
              </div>
            </div>
            {getOpenings(item).map(({ id, design: d }, index) => (
              <div key={id} className="report-opening">
                <div>
                  <h3>
                    A{index + 1} · {designLabel(d)} · {dims(d.width, d.height)}
                  </h3>
                  <p>
                    {openingDetails(d, quote.book)}
                    {isSliderSystem(d.system) && d.mesh && ' · Mesh'}
                  </p>
                  {panelBoxes(d).map(({ sash, glass }, i) => {
                    const direction = panelDirection(i, d.panelCount)
                    const motion = isSliderSystem(d.system)
                      ? direction === 0
                        ? 'Stationary'
                        : direction > 0
                          ? 'Slides right'
                          : 'Slides left'
                      : d.system === 'doubleDoor'
                        ? (i === 0 ? 'left' : 'right') + ' hinge'
                        : d.system === 'door' || d.system === 'casement'
                          ? d.hinge + ' hinge'
                          : d.system === 'awning'
                            ? 'Top-hung outward'
                            : 'Fixed'
                    return (
                      <p key={i}>
                        <b>
                          P{i + 1} · {motion}
                        </b>
                        {d.system !== 'fixed' && ' · Sash ' + dims(sash.width, sash.height)} · Glass{' '}
                        {dims(glass.width, glass.height)}
                      </p>
                    )
                  })}
                </div>
                {d.system !== 'fixed' && <OpeningPlan design={d} />}
              </div>
            ))}
            {item.notes && <p className="whitespace-pre-wrap border-t pt-3">{item.notes}</p>}
          </section>
        )),
      )}
    </>
  )
}

function Installation({ scope, customer }: { scope: Scope; customer: Customer }) {
  const { quote, paper } = scope
  const edit = useWorkspace((s) => s.editQuote)
  const done = (item: Design) => {
    const record = quote.installation?.[item.id]
    return record?.size === sizeOf(item) ? record.done : []
  }
  function toggle(item: Design, key: (typeof taskKeys)[number]) {
    // Keep the complete draft, including designs excluded from this report.
    const { draft } = useWorkspace.getState()
    const was = done(item)
    const next = was.includes(key) ? was.filter((k) => k !== key) : [...was, key]
    edit({ ...draft, installation: { ...draft.installation, [item.id]: { size: sizeOf(item), done: next } } })
  }
  return (
    <>
      <p>
        <b>{customer.name}</b> · {paper.site || customer.address} {customer.phone && ' · ' + customer.phone}
      </p>
      <p className="mt-2 text-slate-600">
        Check each task after completing all units for the design.{' '}
        {quote.items.reduce((n, i) => n + done(i).length, 0)} of {quote.items.length * taskKeys.length} tasks
        complete.
      </p>
      {schedule(quote.items).map(([location, items]) => (
        <section key={location}>
          <h2>
            {location} · Qty {unitCount(items)}
          </h2>
          {items.map((item) => (
            <div key={item.id} className="install-row">
              <div className="h-24">
                <WindowDrawing mode="print" design={item} />
              </div>
              <div>
                <h3>
                  {item.code} · {item.name || designLabel(item)} · Qty {item.quantity}
                </h3>
                <p>
                  {dims(item.width, item.height)} · {finishNames[item.finish]}
                </p>
                {item.notes && <p className="whitespace-pre-wrap text-slate-600">{item.notes}</p>}
                <div className="install-checks">
                  {taskKeys.map((key) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        aria-label={item.code + ' ' + tasks[key]}
                        checked={done(item).includes(key)}
                        onChange={() => toggle(item, key)}
                      />
                      <span aria-hidden="true">{done(item).includes(key) ? '✓' : ''}</span>
                      {tasks[key]}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </section>
      ))}
      <section className="report-terms">
        <div className="report-signature">Installer · Date</div>
        <div className="report-signature">Customer · Date</div>
      </section>
    </>
  )
}

function UnitLabels({
  quote,
  columns,
  start,
  limit,
}: {
  quote: Quote
  columns: number
  start: number
  limit: number
}) {
  const units = labelUnits(quote, start, limit)
  return (
    <>
      {Array.from({ length: Math.ceil(units.length / columns) }, (_, row) => (
        <div key={row} className="label-row" data-columns={columns}>
          {units.slice(row * columns, (row + 1) * columns).map(({ item, serial, ref, payload }) => (
            <div className="unit-label" data-unit={ref} key={item.id + '-' + serial}>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-600">Demo · {quote.number}</p>
                <h3>
                  {item.code} · {serial}/{item.quantity}
                </h3>
                <p>{room(item)}</p>
                <p>{dims(item.width, item.height)}</p>
                <p>{finishNames[item.finish]}</p>
              </div>
              <QRCodeSVG value={payload} level="M" title={'Scan ' + ref} marginSize={4} />
              <p className="col-span-full font-mono text-[10px]">{ref}</p>
            </div>
          ))}
        </div>
      ))}
    </>
  )
}

interface WorkshopProps {
  scope: Scope
  customer: Customer
  report: Exclude<Report, 'Quotation'>
  start: number
  limit: number
  cuttingOptions?: CuttingOptions
  onCuttingOptionsChange?: (next: CuttingOptions) => void
}
export function Workshop({
  scope,
  report,
  customer,
  start,
  limit,
  cuttingOptions = {},
  onCuttingOptionsChange = () => {},
}: WorkshopProps) {
  const mode = useWorkspace((s) => s.mode)
  const isDemo = mode === 'demo'
  const { quote, paper, amounts } = scope
  if (report === 'Labels & QR')
    return <UnitLabels quote={quote} columns={paper.columns} start={start} limit={limit} />
  const internal = report === 'Cost analysis' || report === 'Purchase list'
  return (
    <div className="work-report">
      <header className="report-letterhead">
        <div>
          <p className="quote-caption text-primary">
            {isDemo ? 'Demo' : paper.company} {internal ? '· Internal costs' : isDemo ? '· ' + paper.company : ''}
          </p>
          <h1>{report}</h1>
          <p>
            {quote.title} · {quote.items.length} {quote.items.length === 1 ? 'design' : 'designs'} · Qty{' '}
            {unitCount(quote.items)} · {area(quote.items, paper.areaUnit)}
          </p>
        </div>
        <div className="text-right">
          <strong>{quote.number}</strong>
          <p>{dateLabel(quote.date)}</p>
          {quote.book && <p>Catalog v{quote.book.definitions.revision}</p>}
        </div>
      </header>
      {internal && amounts.missing.length > 0 && (
        <p className="mb-4 bg-amber-50 p-3 text-amber-950">
          Incomplete pricing · {amounts.missing.length} missing rates in this quote. All totals are provisional.
        </p>
      )}
      {report === 'Elevations' && <Elevations scope={scope} />}
      {report === 'Cost analysis' && <Analysis scope={scope} />}
      {report === 'Purchase list' && <PurchaseList scope={scope} />}
      {report === 'Production' && <Production scope={scope} />}
      {report === 'Cutting plan' && (
        <CuttingPlanView scope={scope} options={cuttingOptions} onOptionsChange={onCuttingOptionsChange} />
      )}
      {report === 'Installation' && <Installation scope={scope} customer={customer} />}
      <footer className="quote-disclaimer">
        {isDemo
          ? 'Sample data only · Check dimensions and rules before use.'
          : `${paper.company} · Check dimensions and site tolerances before fabrication.`}
      </footer>
    </div>
  )
}
