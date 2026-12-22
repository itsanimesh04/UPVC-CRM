import { useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Calculator,
  ChevronDown,
  ClipboardCheck,
  Download,
  FileText,
  Hammer,
  PanelsTopLeft,
  Printer,
  QrCode,
  Save,
  Scissors,
  Search,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Customer, CuttingOptions, Design, Quote } from '@shared'
import { useWorkspace } from '@/store'
import { Quotation } from '../quotes/Preview'
import { ReportSettings } from './ReportSettings'
import { Workshop } from './Workshop'
import { dims, reports, reportCsv, reportScope, unitCount, type Report, type Scope } from './scope'
import './reports.css'

const icons = [FileText, PanelsTopLeft, Calculator, ShoppingCart, Hammer, Scissors, ClipboardCheck, QrCode]
const batchSize = 60

function download(report: Report, scope: Scope, cuttingOptions?: CuttingOptions) {
  const blob = new Blob(['\uFEFF', reportCsv(report, scope, cuttingOptions)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download =
    [scope.quote.number, report.toLowerCase().replaceAll(' ', '-'), scope.partial ? 'selected' : 'all'].join('-') +
    '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function DesignSelection({
  items,
  selected,
  change,
}: {
  items: Design[]
  selected: Set<string>
  change: (ids: Set<string>) => void
}) {
  const [search, setSearch] = useState('')
  const visible = items.filter((i) =>
    [i.code, i.location, i.floor, i.name].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const count = visible.filter((i) => selected.has(i.id)).length
  function toggle(group: Design[], checked: boolean) {
    const ids = new Set(selected)
    for (const item of group) {
      if (checked) ids.add(item.id)
      else ids.delete(item.id)
    }
    change(ids)
  }
  return (
    <div className="report-filter">
      <h2 className="quote-caption">
        Designs{' '}
        <span>
          {selected.size} / {items.length}
        </span>
      </h2>
      <label className="report-search">
        <Search size={16} />
        <input
          type="search"
          aria-label="Search designs"
          placeholder="Search designs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {visible.length ? (
        <label>
          <input
            type="checkbox"
            ref={(el) => {
              if (el) el.indeterminate = count > 0 && count < visible.length
            }}
            checked={count === visible.length}
            onChange={(e) => toggle(visible, e.target.checked)}
          />
          {search.trim() ? 'All matches' : 'All designs'}
        </label>
      ) : (
        <p className="p-2 text-sm">No matching designs</p>
      )}
      {visible.map((i) => (
        <label key={i.id}>
          <input
            type="checkbox"
            aria-label={'Include ' + i.code}
            checked={selected.has(i.id)}
            onChange={(e) => toggle([i], e.target.checked)}
          />
          <span>
            <b>{i.code}</b> {i.location || i.name}
            <small>
              {i.floor && 'Floor ' + i.floor + ' · '}
              {dims(i.width, i.height)}
              {i.quantity > 1 ? ' · Qty ' + i.quantity : ''}
            </small>
          </span>
        </label>
      ))}
      {search.trim() && !!visible.length && (
        <Button size="sm" variant="outline" onClick={() => change(new Set(visible.map((i) => i.id)))}>
          Only matches
        </Button>
      )}
    </div>
  )
}

interface CenterProps {
  quote: Quote
  customer: Customer
  initialIds: string[]
  gallery: boolean
  onClose: () => void
  onSave: () => void
}
export default function ReportCenter({ quote, customer, initialIds, gallery, onClose, onSave }: CenterProps) {
  const dirty = useWorkspace((s) => s.dirty)
  const [report, setReport] = useState<Report>('Quotation')
  const [selected, select] = useState(() => new Set(initialIds.length ? initialIds : quote.items.map((i) => i.id)))
  const [settings, setSettings] = useState(false)
  const [showFilters, expand] = useState(false)
  const [batch, setBatch] = useState(0)
  const [cuttingOptions, setCuttingOptions] = useState<CuttingOptions>({})
  const stage = useRef<HTMLDivElement>(null)
  const scope = useMemo(() => reportScope(quote, selected), [quote, selected])
  const count = unitCount(scope.quote.items)
  const csv = ['Cost analysis', 'Purchase list', 'Production', 'Cutting plan'].includes(report)
  const back = gallery ? 'Back to project gallery' : 'Back to editor'
  function reset() {
    stage.current?.scrollTo(0, 0)
    setBatch(0)
  }
  function choose(r: Report) {
    setReport(r)
    expand(false)
    reset()
  }
  return (
    <main className="quote-preview">
      <header className="report-bar">
        <Button variant="ghost" aria-label={back} onClick={onClose}>
          <ArrowLeft />
          <span>{back}</span>
        </Button>
        <h1>Report center</h1>
        <p>
          {quote.number} · {quote.title}
        </p>
        <div className="report-actions">
          {dirty && (
            <Button variant="outline" title="Save quote" aria-label="Save quote" onClick={onSave}>
              <Save />
              <span>Save quote</span>
            </Button>
          )}
          <Button
            variant="outline"
            title="Report settings"
            aria-label="Report settings"
            onClick={() => setSettings(true)}
          >
            <SlidersHorizontal />
            <span>Report settings</span>
          </Button>
          {csv && (
            <Button
              disabled={!count}
              variant="outline"
              aria-label="Export CSV"
              title="Export CSV"
              onClick={() => download(report, scope, cuttingOptions)}
            >
              <Download />
              <span>Export CSV</span>
            </Button>
          )}
          <Button
            disabled={!count}
            title="Print or save as PDF"
            aria-label={'Print ' + report.toLowerCase()}
            onClick={() => window.print()}
          >
            <Printer />
            Print <span>{report.toLowerCase()}</span>
          </Button>
        </div>
      </header>
      <div className="report-mobile">
        <select aria-label="Report" value={report} onChange={(e) => choose(e.target.value as Report)}>
          {reports.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <Button variant="outline" aria-expanded={showFilters} onClick={() => expand(!showFilters)}>
          Designs ({selected.size})<ChevronDown />
        </Button>
      </div>
      <aside className="report-rail" data-open={showFilters}>
        <nav aria-label="Reports">
          <h2 className="quote-caption">Reports</h2>
          {reports.map((r, i) => {
            const Icon = icons[i]
            return (
              <button key={r} aria-current={report === r ? 'page' : undefined} onClick={() => choose(r)}>
                <Icon size={18} />
                {r}
              </button>
            )
          })}
        </nav>
        <DesignSelection
          items={quote.items}
          selected={selected}
          change={(ids) => {
            select(ids)
            reset()
          }}
        />
        <Button className="report-done" onClick={() => expand(false)}>
          Show report
        </Button>
      </aside>
      <div className="report-stage" ref={stage}>
        {!count ? (
          <div className="m-auto flex flex-col items-center gap-4 p-10 text-center">
            <FileText className="text-slate-500" size={32} />
            <p>Select at least one design to preview this report.</p>
            <Button variant="outline" onClick={() => select(new Set(quote.items.map((i) => i.id)))}>
              Include all designs
            </Button>
          </div>
        ) : (
          <>
            {report === 'Labels & QR' && count > batchSize && (
              <div className="report-batch">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!batch}
                  onClick={() => {
                    stage.current?.scrollTo(0, 0)
                    setBatch(batch - 1)
                  }}
                >
                  Previous
                </Button>
                <p>
                  Print labels {batch * batchSize + 1}–{Math.min(count, (batch + 1) * batchSize)} of {count}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={(batch + 1) * batchSize >= count}
                  onClick={() => {
                    stage.current?.scrollTo(0, 0)
                    setBatch(batch + 1)
                  }}
                >
                  Next
                </Button>
              </div>
            )}
            <article className="quote-sheet" aria-label={report}>
              {scope.partial && report !== 'Labels & QR' && (
                <p className="report-extract">
                  Selected designs · {scope.quote.items.length} of {quote.items.length}
                </p>
              )}
              {report === 'Quotation' ? (
                <Quotation scope={scope} customer={customer} />
              ) : (
                <Workshop
                  scope={scope}
                  report={report}
                  customer={customer}
                  start={batch * batchSize}
                  limit={batchSize}
                  cuttingOptions={cuttingOptions}
                  onCuttingOptionsChange={setCuttingOptions}
                />
              )}
            </article>
            <p className="print-hint">Choose “Save as PDF” in the print dialog to keep a copy.</p>
          </>
        )}
      </div>
      {settings && <ReportSettings close={() => setSettings(false)} />}
    </main>
  )
}
