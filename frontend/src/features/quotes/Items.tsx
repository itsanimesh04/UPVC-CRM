import { useLayoutEffect, useRef } from 'react'
import { ArrowRight, Copy, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react'
import { useWorkspace } from '@/store'
import { cloneDesign, designLabel, formatCurrency, isDoorSystem, makeDesign, priceItem, priceQuote, systemNames, type Design, type System } from '@shared'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { WindowDrawing } from '@/features/designer/WindowDrawing'
import { Heading } from '@/components/controls'
import { AdjustmentLines } from './AdjustmentLines'

export function nextCode(items: Design[], system: System) {
  const codes = new Set(items.map(d => d.code.toUpperCase()))
  const prefix = isDoorSystem(system) ? 'D' : 'W'
  let i = 1
  while (codes.has(prefix + String(i).padStart(2,'0'))) i++
  return prefix + String(i).padStart(2,'0')
}

interface Props {
  breakdown(): void
  form(item: Design, adding: boolean): void
  select(id: string): void
}
export function Items({ breakdown, form, select }: Props) {
  const { draft, activeId, removeItem, addItem, business } = useWorkspace()
  const { total, missing } = priceQuote(draft)
  const add = (system: System) => form(makeDesign(nextCode(draft.items, system), system), true)
  const stripRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    const strip = stripRef.current
    const el = list?.querySelector<HTMLElement>('[data-selected="true"]')
    if (!el || !list || !strip) return
    // Reveal the saved item on mount and when the list switches orientation.
    // Scroll only the item containers, keeping the editor's page position intact.
    const revealSelection = () => {
      const er = el.getBoundingClientRect()
      if (list.scrollWidth > list.clientWidth) {
        const lr = list.getBoundingClientRect()
        if (er.left < lr.left) list.scrollLeft -= lr.left - er.left
        else if (er.right > lr.right) list.scrollLeft += er.right - lr.right
      }
      if (strip.scrollHeight > strip.clientHeight) {
        const sr = strip.getBoundingClientRect()
        if (er.top < sr.top) strip.scrollTop -= sr.top - er.top
        else if (er.bottom > sr.bottom) strip.scrollTop += er.bottom - sr.bottom
      }
    }
    revealSelection()
    const observer = new ResizeObserver(revealSelection)
    observer.observe(list)
    observer.observe(strip)
    return () => observer.disconnect()
  }, [activeId])
  return <aside className="items">
    <div className="pane-title">
      <h2>Quote items</h2>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" aria-label="New item"><Plus /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            {(Object.keys(systemNames) as System[]).map(system =>
              <DropdownMenuItem key={system} onSelect={() => add(system)}>{systemNames[system]}</DropdownMenuItem>)}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <div className="items-strip" ref={stripRef}>
      <div className="item-list" ref={listRef}>
        {draft.items.map(item =>
          <div key={item.id} className="item-row" data-selected={activeId === item.id}>
            <button className="item-pick" aria-pressed={activeId === item.id} onClick={() => select(item.id)}>
              <div className="item-thumb"><WindowDrawing design={item} mode="thumbnail" /></div>
              <div className="min-w-0">
                <strong className="truncate">{item.code}{item.quantity > 1 && ' × ' + item.quantity}</strong>
                <span className="truncate">{item.name || item.location || designLabel(item)}</span>
                <span>{item.width} × {item.height} mm</span>
              </div>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="item-options" size="icon-sm" variant="ghost" aria-label={item.code + ' options'}><Ellipsis /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem onSelect={() => form(item,false)}><Pencil />Edit details</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => addItem(cloneDesign(item, nextCode(draft.items,item.system)))}><Copy />Duplicate</DropdownMenuItem>
                  <DropdownMenuItem disabled={draft.items.length === 1} variant="destructive" onSelect={() => removeItem(item.id)}><Trash2 />Remove</DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>)}
      </div>
      <div className="add-items">
        <button onClick={() => add('slider')}><Plus />Add window</button>
        <button onClick={() => add('door')}><Plus />Add door</button>
      </div>
    </div>
    <div className="quote-total">
      <span>{missing.length ? 'Partial quote total' : 'Quote total'}</span>
      <strong>{formatCurrency(total, business.currency)}</strong>
      <button className="text-action" onClick={breakdown}>View breakdown <ArrowRight /></button>
    </div>
  </aside>
}

export function Breakdown({ select, pricing, materials }: { select(id: string): void; pricing(): void; materials(): void }) {
  const { draft, business } = useWorkspace()
  const amounts = priceQuote(draft)
  return <>
    <Heading title="Quote breakdown">Select an item to review its materials. All amounts use sample rates in {business.currency}.</Heading>
    <div className="divide-y overflow-auto border-y">
      {draft.items.map(item => {
        const line = priceItem(item, draft.rates,draft.book)
        const unit = priceItem({ ...item, quantity: 1 }, draft.rates,draft.book)
        return <button key={item.id} className="quote-entry" onClick={() => select(item.id)}>
          <div className="item-thumb max-w-16 max-sm:hidden"><WindowDrawing design={item} mode="thumbnail" /></div>
          <div><strong>{item.code} · {item.name || item.location || designLabel(item)}</strong>
            <small>{designLabel(item)} · {item.width} × {item.height} mm</small>
            <small>{item.quantity} × {formatCurrency(unit.total, business.currency)} {line.missing.length > 0 && '(partial)'}</small>
          </div>
          <strong className="ml-auto">{formatCurrency(line.total, business.currency)}</strong><ArrowRight className="size-4 shrink-0" />
        </button>
      })}
    </div>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={pricing}>Edit rates</Button>
        <Button variant="outline" onClick={materials}>All materials</Button>
      </div>
      <div className="ml-auto text-right">
        <AdjustmentLines quote={draft} amounts={amounts} />
        <b>{amounts.missing.length ? 'Partial total' : 'Quote total'} · {formatCurrency(amounts.total, business.currency)}</b>
      </div>
    </div>
  </>
}
