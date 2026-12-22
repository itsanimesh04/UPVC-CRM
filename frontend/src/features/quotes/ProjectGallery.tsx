import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowLeft, ArrowRight, BookOpen, ChevronDown, Copy, FilePenLine, LayoutGrid, List, Palette, Pencil,
  Plus, Redo2, Search, Trash2, Undo2, X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Choice, Heading } from '@/components/controls'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { bindDesign, validateDesign, finishNames, formatCurrency, priceQuote, type Currency, type Design, type Finish, type Quote } from '@shared'
import { area } from '@/features/reports/scope'
import { WindowDrawing } from '@/features/designer/WindowDrawing'
import { useWorkspace } from '@/store'
import { AdjustmentLines } from './AdjustmentLines'
import { copyDesigns, courtyardExample, galleryRow, orderDesigns, visibleDesigns, type GalleryRow } from './gallery'
import './ProjectGallery.css'

interface GalleryProps {
  selection: {current: string[]}
  onEdit(id: string): void
  onCreate(): void
  onDetails(item: Design): void
  onBreakdown(): void
  onPricing?(): void
}

function toggle(ids: Set<string>, id: string) {
  const next = new Set(ids)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

function DesignCard({ row, selected, currency, onSelect, onEdit, onDetails, earlier, later }: {
  row: GalleryRow
  selected: boolean
  currency: Currency
  onSelect(): void
  onEdit(): void
  onDetails(): void
  earlier?: () => void
  later?: () => void
}) {
  const { item, label, glass, unit, total, partial } = row
  const location = [item.name && item.location, item.floor && 'Floor ' + item.floor].filter(Boolean).join(' · ')
  return <article aria-label={'Design ' + item.code} className="pg-card" data-selected={selected}>
    <header>
      <input type="checkbox" aria-label={'Select ' + item.code} checked={selected} onChange={onSelect} />
      <h3 className="truncate" title={item.code + ' · ' + (item.name || item.location || label)}>
        <span>{item.code}</span> {item.name || item.location || label}
      </h3>
      {(earlier || later) && <div className="flex">
        <Button variant="ghost" size="icon-sm" title="Move earlier" aria-label={'Move ' + item.code + ' earlier'}
          disabled={!earlier} onClick={earlier}><ArrowLeft /></Button>
        <Button variant="ghost" size="icon-sm" title="Move later" aria-label={'Move ' + item.code + ' later'}
          disabled={!later} onClick={later}><ArrowRight /></Button>
      </div>}
    </header>
    <button className="pg-picture" id={'pg-drawing-' + item.id} aria-label={'Open ' + item.code + ' in designer'} onClick={onEdit}>
      <WindowDrawing design={item} mode="thumbnail" />
    </button>
    <div className="pg-spec">
      <div className="flex items-center justify-between gap-2">
        <strong>{item.width} × {item.height} mm</strong>
        <span className="shrink-0 font-medium">Qty {item.quantity}</span>
      </div>
      <p>{label}</p>
      {location && <p>{location}</p>}
      <p><span className="pg-swatch" data-finish={item.finish} />{finishNames[item.finish]} · {glass}</p>
    </div>
    <div className="pg-prices">
      <span>Cost · {formatCurrency(unit, currency)} each</span>
      <strong>{partial && <small>Partial</small>}{formatCurrency(total, currency)}</strong>
    </div>
    <footer>
      <Button size="sm" variant="ghost" aria-label={'Details for ' + item.code} onClick={onDetails}>
        <FilePenLine /> Details
      </Button>
      <Button size="sm" variant="outline" aria-label={'Edit ' + item.code} onClick={onEdit}>
        <Pencil /> Edit design
      </Button>
    </footer>
  </article>
}

function QuoteSummary({ draft, onBreakdown, onPricing }: { draft: Quote; onBreakdown(): void; onPricing?(): void }) {
  const business = useWorkspace(s => s.business)
  const amounts = useMemo(() => priceQuote(draft), [draft])
  const units = draft.items.reduce((sum, item) => sum + item.quantity, 0)
  return <aside className="pg-summary" aria-label="Quote summary">
    <div className="pg-counts">
      <h3>Quote summary</h3>
      <dl>
        <div><dt>Designs</dt><dd>{draft.items.length}</dd></div>
        <div><dt>Total units</dt><dd>{units}</dd></div>
        <div><dt>Total area</dt><dd>{area(draft.items, business.areaUnit)}</dd></div>
      </dl>
    </div>
    <div className="pg-amount">
      <AdjustmentLines quote={draft} amounts={amounts} />
      <span>{amounts.missing.length ? 'Partial quote total' : 'Quote total'}</span>
      <strong>{formatCurrency(amounts.total, business.currency)}</strong>
      {amounts.missing.length > 0 && <p role="status" className="text-destructive">
        Excludes {amounts.missing.length} missing {amounts.missing.length === 1 ? 'rate' : 'rates'}.
      </p>}
    </div>
    <div className="pg-summary-actions flex flex-col gap-2">
      <Button variant="outline" onClick={onBreakdown}>View breakdown <ArrowRight /></Button>
      {onPricing && <Button variant="ghost" size="sm" onClick={onPricing}>Edit rates &amp; adjustments</Button>}
    </div>
  </aside>
}

function Library({ onAdd, close }: { onAdd(items: Design[]): void; close(): void }) {
  const { quotes, draft, business } = useWorkspace()
  const [query, setQuery] = useState('')
  const [project, setProject] = useState('')
  const [checked, setChecked] = useState(new Set<string>())
  const [example] = useState(() => ({ id:'example-layouts', number:'Demo', title:'Example layouts', items:[courtyardExample()] }))
  const entries = useMemo(() => [example, ...quotes].flatMap(quote => quote.items.map(source => {
    // The destination can have wider profiles or a different divider rule.
    const item = bindDesign(source, draft.book)
    const problem = validateDesign(item)
    const row = problem ? null : galleryRow(item, draft.rates,draft.book)
    return {quote, item, row, problem, key:JSON.stringify([quote.id, item.id])}
  })), [example, quotes, draft.rates,draft.book])
  const results = entries.filter(({ quote, row, item }) =>
    (!project || project === quote.id) &&
    [quote.number, quote.title, row?.search ?? (item.code+' '+item.name)].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  const selected = entries.filter(entry => checked.has(entry.key))
  return <>
    <Heading title="Design library">
      Copies use this quote’s catalog and rates. Unavailable parts revert to the base component.
    </Heading>
    <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_210px]">
      <Input aria-label="Search saved designs" type="search" placeholder="Search saved designs"
        value={query} onChange={event => setQuery(event.target.value)} />
      <select className="pg-select" aria-label="Saved project" value={project} onChange={e => setProject(e.target.value)}>
        <option value="">All designs</option>
        <option value={example.id}>{example.title}</option>
        {quotes.map(q => <option key={q.id} value={q.id}>{q.number} · {q.title}</option>)}
      </select>
    </div>
    <div className="min-h-0 divide-y overflow-auto overscroll-contain border-y">
      {!results.length && <p className="py-8 text-center text-muted-foreground">No saved designs match.</p>}
      {results.map(({ quote, item, row, key, problem }) => !row ?
        <div key={key} className="px-2 py-4 text-sm text-muted-foreground">
          <strong>{item.code} · {quote.title}</strong>
          <p>Incompatible with this catalog. {problem}</p>
        </div> :
        <label className="pg-library-row" key={key}>
          <input type="checkbox" checked={checked.has(key)} onChange={() => setChecked(toggle(checked, key))}
            aria-label={'Select ' + item.code + ' from ' + quote.title} />
          <span className="pg-mini"><WindowDrawing design={item} mode="thumbnail" /></span>
          <span className="min-w-0">
            <strong>{item.code} · {item.name || item.location || row.label}</strong>
            <small>{quote.title} · {quote.number}</small>
            <small>{row.label} · <span className="whitespace-nowrap">{item.width} × {item.height} mm</span></small>
          </span>
          <span className="text-right">
            <strong>{formatCurrency(row.total, business.currency)}</strong>
            <small>{row.partial && 'Partial · '}Qty {item.quantity}</small>
          </span>
        </label>,
      )}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-[13px]" role="status">{selected.length} selected</span>
      <Button variant="outline" onClick={close}>Cancel</Button>
      <Button disabled={!selected.length} onClick={() => onAdd(selected.map(entry => entry.item))}>
        Add to project
      </Button>
    </div>
  </>
}

function preventWorkspaceShortcut(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey)) return
  const key = event.key.toLowerCase()
  if (['s', 'p', 'z', 'y'].includes(key)) event.stopPropagation()
  if (key === 's' || key === 'p') event.preventDefault()
}

function Gallery({ selection, onEdit, onCreate, onDetails, onBreakdown, onPricing }: GalleryProps) {
  const { draft, editQuote, business, canUndo, canRedo, undo, redo } = useWorkspace()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [order, setOrder] = useState('project')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [checked, setChecked] = useState(new Set<string>())
  const [dialog, setDialog] = useState<'library' | 'finish' | 'delete' | null>(null)
  const [finish, setFinish] = useState<Finish>('graphite')
  const firstCopy = useRef<string | null>(null)
  const rows = useMemo(() => draft.items.map(item => galleryRow(item, draft.rates,draft.book)), [draft])
  const systems = new Set(rows.flatMap(row => row.systems))
  if (filter.startsWith('system-')) systems.add(filter.slice('system-'.length))
  const visible = visibleDesigns(rows, query, filter, order)
  const selected = visible.filter(row => checked.has(row.item.id)).map(row => row.item)
  const selectedIds = new Set(selected.map(item => item.id))
  useLayoutEffect(() => {
    selection.current = selected.map(item => item.id)
    return () => { selection.current = [] }
  }, [selection, selected])
  const all = !!visible.length && selected.length === visible.length
  const canDelete = selected.length < draft.items.length
  const close = () => setDialog(null)
  const clear = () => setChecked(new Set())

  useLayoutEffect(() => {
    if (!firstCopy.current) return
    const picture = document.getElementById('pg-drawing-' + firstCopy.current)
    firstCopy.current = null
    picture?.closest('article')?.scrollIntoView({ block: 'nearest' })
    picture?.focus({ preventScroll: true })
  }, [draft.items])

  function resetView() {
    clear()
    setQuery('')
    setFilter('')
    setOrder('project')
  }
  function changeItems(items: Design[]) {
    editQuote({ ...draft, items })
    close()
    clear()
  }
  function copy(sources: Design[]) {
    if (!sources.length) return
    const copies = copyDesigns(draft.items, sources)
    firstCopy.current = copies[0].id
    changeItems([...draft.items, ...copies])
    resetView()
    toast.success(copies.length === 1 ? 'Added ' + copies[0].code : copies.length + ' designs added')
  }
  function reorder(index?: number, offset = 0) {
    const items = visible.map(row => row.item)
    if (index !== undefined) {
      const [item] = items.splice(index, 1)
      items.splice(index + offset, 0, item)
    }
    editQuote({ ...draft, items: orderDesigns(draft.items, items) })
    setOrder('project')
  }

  return <main className="project-gallery">
    <div className="pg-shell">
      <header className="pg-title">
        <h2>Project designs</h2>
        <div className="pg-history">
          <Button size="icon-sm" variant="ghost" title="Undo" aria-label="Undo" disabled={!canUndo}
            onClick={() => { clear(); undo() }}><Undo2 /></Button>
          <Button size="icon-sm" variant="ghost" title="Redo" aria-label="Redo" disabled={!canRedo}
            onClick={() => { clear(); redo() }}><Redo2 /></Button>
        </div>
        <div className="pg-actions">
          <Button variant="outline" onClick={() => setDialog('library')}><BookOpen /> Design library</Button>
          <Button onClick={() => { resetView(); onCreate() }}><Plus /> Add design</Button>
        </div>
      </header>
      <QuoteSummary draft={draft} onBreakdown={onBreakdown} onPricing={onPricing} />
      <section className="pg-content" aria-label="Design gallery">
        <div className="pg-toolbar">
          <div className="relative min-w-0">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <Input type="search" aria-label="Search designs" placeholder="Search designs" className="bg-white pl-9"
              value={query} onChange={e => { setQuery(e.target.value); clear() }} />
          </div>
          <div className="relative">
            <select className="pg-select" aria-label="Filter designs" value={filter}
              onChange={e => { setFilter(e.target.value); clear() }}>
              <option value="">All designs</option>
              <option value="missing">Missing rates</option>
              <optgroup label="System">
                {[...systems].map(label =>
                  <option key={label} value={'system-' + label}>{label}</option>)}
              </optgroup>
              <optgroup label="Finish">
                {Object.entries(finishNames).map(([id, name]) => <option key={id} value={'finish-' + id}>{name}</option>)}
              </optgroup>
            </select>
            <ChevronDown />
          </div>
          <div className="relative">
            <select className="pg-select" aria-label="Sort designs" value={order} onChange={e => setOrder(e.target.value)}>
              <option value="project">Project order</option>
              <option value="code">Code A–Z</option>
              <option value="location">Location A–Z</option>
              <option value="amount">Highest price</option>
              <option value="quantity">Largest quantity</option>
            </select>
            <ChevronDown />
          </div>
        </div>
        <div className="pg-selection">
          <label>
            <input type="checkbox" aria-label="Select all visible designs" checked={all} disabled={!visible.length}
              ref={node => { if (node) node.indeterminate = !!selected.length && !all }}
              onChange={() => setChecked(new Set(all ? [] : visible.map(row => row.item.id)))} />
            {selected.length ? selected.length + ' selected' : 'Select all'}
          </label>
          {selected.length > 0 ? <>
            <Button size="sm" variant="outline" aria-label="Copy selected" onClick={() => copy(selected)}>
              <Copy /> Copy
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setFinish(selected[0].finish); setDialog('finish') }}>
              <Palette /> Change finish
            </Button>
            <Button size="sm" variant="outline" className="text-destructive" aria-label="Delete selected"
              disabled={!canDelete} onClick={() => setDialog('delete')}><Trash2 /> Delete</Button>
            {!canDelete && <small>Keep at least one design.</small>}
            <Button size="icon-sm" variant="ghost" aria-label="Clear selection" onClick={clear}><X /></Button>
          </> : <>
            {(query || filter) && <Button size="sm" variant="ghost" onClick={resetView}>Clear filters</Button>}
            {order !== 'project' && visible.length > 1 &&
              <Button size="sm" variant="outline" onClick={() => reorder()}>Use this order</Button>}
            <span role="status">{visible.length} of {rows.length} {rows.length === 1 ? 'design' : 'designs'}</span>
            <div className="flex rounded-md border bg-white p-0.5" role="group" aria-label="Gallery view">
              <Button size="icon-sm" variant={viewMode === 'grid' ? 'secondary' : 'ghost'} aria-label="Grid view"
                aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}><LayoutGrid /></Button>
              <Button size="icon-sm" variant={viewMode === 'list' ? 'secondary' : 'ghost'} aria-label="Table view"
                aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}><List /></Button>
            </div>
          </>}
        </div>
        {!visible.length && <div className="pg-empty">No matching designs. Try another search or filter.</div>}
        {viewMode === 'grid' ? <div className="pg-grid">
          {visible.map((row, index) => <DesignCard key={row.item.id} row={row} currency={business.currency}
            selected={selectedIds.has(row.item.id)} onSelect={() => setChecked(toggle(checked, row.item.id))}
            onEdit={() => onEdit(row.item.id)} onDetails={() => onDetails(row.item)}
            earlier={order === 'project' && index > 0 ? () => reorder(index, -1) : undefined}
            later={order === 'project' && index < visible.length - 1 ? () => reorder(index, 1) : undefined} />)}
        </div> : visible.length > 0 && <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full text-left text-xs tabular-nums" aria-label="Design schedule table">
            <thead className="border-b bg-muted text-muted-foreground">
              <tr>
                <th className="p-2.5"><span className="sr-only">Select</span></th>
                <th className="p-2.5">Design</th>
                <th className="p-2.5">System &amp; Glass</th>
                <th className="p-2.5 text-right">Size (mm)</th>
                <th className="p-2.5 text-right">Area</th>
                <th className="p-2.5 text-right">Qty</th>
                <th className="p-2.5 text-right">Unit</th>
                <th className="p-2.5 text-right">Total</th>
                <th className="p-2.5 text-right"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.map((row) => <tr key={row.item.id} className="hover:bg-muted/50">
                <td className="p-2.5">
                  <input type="checkbox" aria-label={'Select ' + row.item.code}
                    checked={selectedIds.has(row.item.id)} onChange={() => setChecked(toggle(checked, row.item.id))} />
                </td>
                <td className="p-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-9 w-12 shrink-0"><WindowDrawing design={row.item} mode="thumbnail" /></div>
                    <div>
                      <strong className="text-primary">{row.item.code}</strong>
                      <span className="block text-muted-foreground">{row.item.name || row.item.location || row.label}</span>
                    </div>
                  </div>
                </td>
                <td className="p-2.5">
                  <div>{row.label}</div>
                  <small className="text-muted-foreground">{finishNames[row.item.finish]} · {row.glass}</small>
                </td>
                <td className="p-2.5 text-right">{row.item.width} × {row.item.height}</td>
                <td className="p-2.5 text-right">{area([row.item], business.areaUnit)}</td>
                <td className="p-2.5 text-right">{row.item.quantity}</td>
                <td className="p-2.5 text-right">{formatCurrency(row.unit, business.currency)}</td>
                <td className="p-2.5 text-right font-semibold">{formatCurrency(row.total, business.currency)}</td>
                <td className="p-2.5 text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => onDetails(row.item)}>Details</Button>
                    <Button size="sm" variant="outline" onClick={() => onEdit(row.item.id)}>Edit</Button>
                  </div>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>}
      </section>
    </div>

    {dialog && <Dialog open onOpenChange={open => { if (!open) close() }}>
      <DialogContent className={'flex max-h-[90dvh] flex-col gap-5 overflow-auto p-5 sm:p-6 ' +
        (dialog === 'library' ? 'sm:max-w-[730px]' : 'sm:max-w-[450px]')} onKeyDown={preventWorkspaceShortcut}>
        {dialog === 'library' && <Library onAdd={copy} close={close} />}
        {dialog === 'finish' && <>
          <Heading title="Change finish">
            Apply one finish to the frame and all sashes in {selected.length} selected {selected.length === 1 ? 'design' : 'designs'}.
          </Heading>
          <Choice<Finish> label="Frame finish" choices={finishNames} value={finish} onChange={setFinish} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={() => changeItems(draft.items.map(item => selectedIds.has(item.id) ? { ...item, finish } : item))}>
              Apply finish
            </Button>
          </div>
        </>}
        {dialog === 'delete' && <>
          <Heading title="Delete selected designs?">
            Remove {selected.map(item => item.code).join(', ')} from this quote? You can undo this change.
          </Heading>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button variant="destructive" disabled={!canDelete} onClick={() =>
              changeItems(draft.items.filter(item => !selectedIds.has(item.id)))}>Delete designs</Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>}
  </main>
}

// Never carry filters or selected IDs into a different project.
export function ProjectGallery(props: GalleryProps) {
  const id = useWorkspace(state => state.draft.id)
  return <Gallery key={id} {...props} />
}
