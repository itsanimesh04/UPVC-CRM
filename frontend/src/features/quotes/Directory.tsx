import { useState, type FormEvent } from 'react'
import { ArrowRight, ChevronRight, LayoutDashboard, Pencil, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Actions, Choice, Heading, TextField } from '@/components/controls'
import { customerSchema, formatCurrency, priceQuote, systemNames, type Customer, type QuoteStatus, type System } from '@shared'
import { area } from '@/features/reports/scope'
import { getCloudBridge } from '@/adapters/cloudBridge'
import { useWorkspace } from '@/store'

type Page =
  | { type: 'customers' | 'quotes' }
  | { type: 'customer'; customer?: Customer; returnTo?: NewQuote }
  | NewQuote
  | { type: 'edit' }

export type DirectoryPage = Page
type NewQuote = { type: 'new'; customerId?: string; title?: string; system?: System }
type Props = { page: Page; go(page: Page): void; close(): void; leave(action: () => void): void; onDashboard?(): void }
export const statusNames: Record<QuoteStatus,string> = { draft: 'Draft', quoted: 'Quoted', won: 'Won', lost: 'Lost' }

function ContactForm({ page, go }: Props & { page: Extract<Page, {type:'customer'}> }) {
  const { customer, returnTo } = page
  const [error, setError] = useState('')
  const back = () => go(returnTo ?? { type: 'customers' })
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const parsed = customerSchema.safeParse({ ...values, id: customer?.id ?? crypto.randomUUID() })
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    const store = useWorkspace.getState()
    const bridge = getCloudBridge()
    if (bridge && store.mode === 'supabase') {
      try {
        await bridge.saveCustomer(parsed.data, !customer)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save customer.')
        return
      }
    }
    if (customer) store.updateCustomer(parsed.data)
    else store.addCustomer(parsed.data)
    const err = useWorkspace.getState().storageError
    if (err) return setError(err)
    toast.success('Customer saved')
    if (!returnTo) back()
    else go({ ...returnTo, customerId: parsed.data.id })
  }
  return <form onSubmit={submit} className="form-stack">
    <Heading title={customer ? 'Edit customer' : 'New customer'}>Use fictional details. Customers are saved in this browser.</Heading>
    <FieldGroup>
      <TextField label="Customer name" name="name" defaultValue={customer?.name} required maxLength={100} autoComplete="off" />
      <div className="two-fields">
        <TextField label="Phone" type="tel" name="phone" defaultValue={customer?.phone} maxLength={25} />
        <TextField label="Email" type="email" name="email" defaultValue={customer?.email} maxLength={120} />
      </div>
      <TextField label="Address" name="address" defaultValue={customer?.address} maxLength={200} />
    </FieldGroup>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <Actions cancel={back} submit="Save customer" />
  </form>
}

function QuoteForm({ page, go, close, leave }: Props & { page: Extract<Page, {type:'new'|'edit'}> }) {
  const { customers, createQuote, editQuote, draft } = useWorkspace()
  const editing = page.type === 'edit'
  const [customerId, setCustomerId] = useState(editing ? draft.customerId : page.customerId ?? '')
  const [title, setTitle] = useState(editing ? draft.title : page.title ?? '')
  const [system, setSystem] = useState<System>(editing ? 'slider' : page.system ?? 'slider')
  const [status, setStatus] = useState(draft.status)
  const [error, setError] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !customerId) return setError('Enter a quote name and select a customer.')
    if (editing) {
      editQuote({ ...draft, title: title.trim(), customerId, status })
      close()
    } else {
      leave(() => { createQuote(title, customerId, system); close() })
    }
  }
  return <form className="form-stack" onSubmit={submit}>
    <Heading title={editing ? 'Edit quote' : 'New quote'}>
      {editing ? draft.number + ' · Status is for local tracking only.' : 'Choose the first item for this project. Add more in the gallery or designer.'}
    </Heading>
    <FieldGroup>
      <TextField label="Quote name" placeholder="Project or address" required value={title} onChange={e => setTitle(e.target.value)} maxLength={90} />
      <Choice label="Customer" placeholder="Select a customer" value={customerId} choices={Object.fromEntries(customers.map(c => [c.id, c.name]))} onChange={setCustomerId} />
      {editing ? <Choice<QuoteStatus> label="Quote status" choices={statusNames} value={status} onChange={setStatus} />
        : <Choice<System> label="First item" choices={systemNames} value={system} onChange={setSystem} />}
    </FieldGroup>
    {!editing && <button type="button" className="text-action self-start" onClick={() => go({
      type: 'customer', returnTo: {type:'new', title, customerId, system},
    })}>
      <Plus />New customer
    </button>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <Actions cancel={close} submit={editing ? 'Apply' : 'Create quote'} />
  </form>
}

export function Directory(props: Props) {
  const { page, go, close, leave, onDashboard } = props
  const { quotes, customers, openQuote, draft, dirty, business } = useWorkspace()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [stage, setStage] = useState('all')
  const [sort, setSort] = useState('recent')
  if (page.type === 'customer') return <ContactForm {...props} page={page} />
  if (page.type === 'new' || page.type === 'edit') return <QuoteForm {...props} page={page} />
  const contactList = page.type === 'customers'
  const match = (...values: string[]) => values.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  const contacts = customers.filter(c => match(c.name, c.phone, c.email, c.address))
  const rows = contactList ? [] : quotes.filter(q => {
    if (filter && filter !== q.customerId) return false
    if (stage === 'active' ? !['draft','quoted'].includes(q.status) : stage !== 'all' && stage !== q.status) return false
    const customer = customers.find(c => c.id === q.customerId)!
    return match(q.title, q.number, customer.name, customer.address, ...q.items.flatMap(i => [i.code,i.location,i.name]))
  }).map(q => ({ q, result: priceQuote(q) })).sort((a,b) => {
    if (sort === 'value') return b.result.total - a.result.total
    if (sort === 'title') return a.q.title.localeCompare(b.q.title)
    const date = b.q.date.localeCompare(a.q.date) || b.q.number.localeCompare(a.q.number, undefined, {numeric:true})
    return sort === 'old' ? -date : date
  })
  return <>
    <Heading title={contactList ? 'Customers' : 'Quotes'}>
      {contactList ? 'Start a quote from a customer or update their details.' : 'Open a saved quote or start a new one.'}
    </Heading>
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-32 flex-1">
        <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
        <Input className="pl-9" aria-label="Search" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {!contactList && <select aria-label="Filter by customer" className="filter-customer" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">All customers</option>
        {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>}
      {!contactList && onDashboard && (
        <Button variant="outline" onClick={onDashboard}>
          <LayoutDashboard data-icon="inline-start" /> Overview
        </Button>
      )}
      <Button onClick={() => go({ type: contactList ? 'customer' : 'new' })}>
        <Plus data-icon="inline-start" />{contactList ? 'New customer' : 'New quote'}
      </Button>
    </div>
    {!contactList && <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
        {Object.entries({ all:'All', active:'Active', ...statusNames }).map(([value, label]) =>
          <Button key={value} size="sm" variant={stage === value ? 'secondary' : 'ghost'}
            aria-pressed={stage === value} onClick={() => setStage(value)}>{label}</Button>)}
      </div>
      <select aria-label="Sort quotes" className="filter-customer" value={sort} onChange={e => setSort(e.target.value)}>
        <option value="recent">Newest first</option><option value="old">Oldest first</option>
        <option value="title">Project name</option><option value="value">Highest total</option>
      </select>
    </div>}
    <div className="min-h-0 overflow-auto">
      {contactList ? <table className="directory">
        <thead><tr><th>Customer</th><th className="hidden sm:table-cell">Contact</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{contacts.map(c =>
          <tr key={c.id}>
            <td><strong>{c.name}</strong><small>{c.address}</small></td>
            <td className="hidden sm:table-cell">{c.phone}<small>{c.email}</small></td>
            <td><div className="flex items-center justify-end gap-1">
              <Button size="icon-sm" variant="ghost" aria-label={'Edit ' + c.name} onClick={() => go({type:'customer',customer:c})}><Pencil /></Button>
              <Button size="sm" variant="outline" onClick={() => go({type:'new',customerId:c.id})}>New quote<ArrowRight data-icon="inline-end" /></Button>
            </div></td>
          </tr>)}</tbody>
      </table> : <div className="divide-y border-y">{rows.map(({q,result}) => {
        const units = q.items.reduce((n,i)=>n+i.quantity,0)
        return <button key={q.id} className="quote-entry" onClick={() => {
          if (draft.id === q.id && !dirty) close()
          else leave(() => { openQuote(q.id); close() })
        }}>
          <div className="min-w-0"><strong>{q.title}</strong><small>{q.number} · {customers.find(c => c.id === q.customerId)!.name}</small>
            <small>{statusNames[q.status]} · {q.items.length} {q.items.length === 1 ? 'design' : 'designs'} · {units} {units === 1 ? 'unit' : 'units'} · {area(q.items, business.areaUnit)}</small>
          </div>
          <span className="ml-auto shrink-0 text-right font-semibold">{formatCurrency(result.total, business.currency)}
            <small>{result.missing.length ? 'Incomplete' : q.date}</small>
          </span>
          <ChevronRight className="size-4 shrink-0"/>
        </button>
      })}</div>}
      {!(contactList ? contacts : rows).length && <p className="py-6 text-center text-muted-foreground">No matches. Try a different search.</p>}
    </div>
  </>
}
