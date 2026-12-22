import { useState, type FormEvent } from 'react'
import { ChevronDown, Minus, Plus, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Actions, Choice, Heading, TextField } from '@/components/controls'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useWorkspace } from '@/store'
import {
  bindDesign,
  componentNames,
  defaultHandle,
  designLabel,
  finishNames,
  formatCurrency,
  getOpenings,
  glassNames,
  handleNames,
  isDoorSystem,
  isHingedSideSystem,
  isSliderSystem,
  parseDimension,
  priceItem,
  systemNames,
  updateOpening,
  validateDesign,
  type Design,
  type Finish,
  type Opening,
  type System,
} from '@shared'

export function itemError(next: Design) {
  const error = validateDesign(bindDesign(next,useWorkspace.getState().draft.book))
  if (error) return error
  if (useWorkspace.getState().draft.items.some(d => d.id !== next.id && d.code.toUpperCase() === next.code.trim().toUpperCase())) {
    return 'Choose a unique item code for this quote.'
  }
}

export function setProperty<K extends keyof Design>(id: string, field: K, value: Design[K]) {
  // Read the committed value here so consecutive blur and click edits compose.
  const { draft, editItem } = useWorkspace.getState()
  const current = draft.items.find(i => i.id === id)
  if (!current) return
  const next = { ...current, [field]: value }
  const error = itemError(next)
  if (error) toast.error(error)
  else editItem(next)
}

type SimpleKey = 'code' | 'quantity' | 'location' | 'width' | 'height'
function Editable({ design, field, label }: { design: Design; field: SimpleKey; label: string }) {
  const value = design[field]
  const isSize = field === 'width' || field === 'height'
  const [text, setText] = useState<string | null>(null)
  const input = {
    value: text ?? String(value),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setText(e.target.value),
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select(),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') { e.currentTarget.value = String(value); e.currentTarget.blur() }
      if (e.key === 'Enter') e.currentTarget.blur()
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      const raw = e.currentTarget.value.trim()
      setText(null)
      if (raw === String(value)) return
      if (isSize) setProperty(design.id, field, parseDimension(raw) ?? 0)
      else if (field === 'quantity') setProperty(design.id, field, Number(raw))
      else setProperty(design.id, field, raw)
    },
  }
  if (field === 'quantity') return <Field>
    <FieldLabel htmlFor="item-qty">Quantity</FieldLabel>
    <div className="stepper">
      <button aria-label="Decrease quantity" disabled={design.quantity <= 1} onClick={() => setProperty(design.id,'quantity',design.quantity - 1)}><Minus /></button>
      <Input id="item-qty" inputMode="numeric" maxLength={3} {...input} />
      <button aria-label="Increase quantity" disabled={design.quantity >= 999} onClick={() => setProperty(design.id,'quantity',design.quantity + 1)}><Plus /></button>
    </div>
  </Field>
  return <TextField label={label} {...input} maxLength={field === 'location' ? 50 : 16}
    title={isSize ? 'Enter millimetres or feet, e.g. 8f' : undefined} suffix={isSize ? 'mm' : undefined} />
}

export function Inspector({ design, system, opening, choose }: {
  design: Design; system(): void; opening: Opening; choose(id: string): void
}) {
  const {rates,book} = useWorkspace(s => s.draft)
  const currency = useWorkspace(s => s.business.currency)
  const item = priceItem(design, rates,book)
  const cell = opening.design
  function configure(changes: Partial<Pick<Design, 'glass' | 'handle'>>) {
    const { draft, editItem } = useWorkspace.getState()
    const current = draft.items.find(item => item.id === design.id)
    if (!current) return
    const next = updateOpening(current, opening.id, changes)
    const error = itemError(next)
    if (error) toast.error(error)
    else editItem(next)
  }
  return <aside className="inspector">
    <h2 className="pane-title"><SlidersHorizontal /> {design.layout ? 'Design' : design.system === 'door' ? 'Door' : 'Window'} properties</h2>
    <div className="inspector-fields">
      <FieldGroup>
        <div className="two-fields">
          <Editable design={design} label="Code" field="code" />
          <Editable design={design} label="Quantity" field="quantity" />
        </div>
        <Editable design={design} label="Location" field="location" />
      </FieldGroup>
      <FieldGroup>
        <h3>Dimensions</h3>
        <div className="two-fields">
          <Editable design={design} label="Width" field="width" />
          <Editable design={design} label="Height" field="height" />
        </div>
      </FieldGroup>
      <FieldGroup>
        <h3>Configuration</h3>
        {design.layout && <select aria-label="Opening properties" className="system-select opening-picker w-full" value={opening.id}
          onChange={e => choose(e.target.value)}>
          {getOpenings(design).map((o,i) => <option key={o.id} value={o.id}>
            Opening A{i+1} · {o.width} × {o.height} mm
          </option>)}
        </select>}
        <Field>
          <FieldLabel htmlFor="system">System</FieldLabel>
          <button className="system-select" id="system" onClick={system}>{designLabel(cell)} <ChevronDown /></button>
        </Field>
        <Choice label="Glass" choices={componentNames(book,cell,'glass',glassNames)} value={cell.glass} onChange={glass => configure({glass})} />
        {cell.system !== 'fixed' && <Choice label="Handle" choices={componentNames(book,cell,'handle',handleNames)} value={cell.handle} onChange={handle => configure({handle})} />}
        <Field>
          <FieldLabel asChild><span>Frame finish</span></FieldLabel>
          <div className="swatches" role="group" aria-label="Frame finish">
            {(Object.keys(finishNames) as Finish[]).map(f =>
              <button key={f} data-finish={f} title={finishNames[f]} aria-label={finishNames[f]}
                aria-pressed={f === design.finish} onClick={() => setProperty(design.id,'finish',f)} />)}
          </div>
        </Field>
      </FieldGroup>
    </div>
    <div className="item-total">
      <span>{item.missing.length ? 'Partial item total' : 'Item total'}</span>
      <strong aria-live="polite">{formatCurrency(item.total, currency)}</strong>
    </div>
  </aside>
}

export function ItemForm({ initial, adding, close }: { initial: Design; adding: boolean; close(): void }) {
  const [error, setError] = useState('')
  const book = useWorkspace(s=>s.draft.book)
  const [glass, setGlass] = useState(initial.glass)
  const [system, setSystem] = useState<System>(initial.system)
  const [hinge, setHinge] = useState(initial.hinge)
  const door = isDoorSystem(initial.system)
  const sideHinged = isHingedSideSystem(system) || system === 'doubleDoor'
  const addLabel = door ? 'Add door' : 'Add window'
  const windowChoices = {
    slider: systemNames.slider,
    slider3: systemNames.slider3,
    fixed: systemNames.fixed,
    casement: systemNames.casement,
    awning: systemNames.awning,
  }
  const doorChoices = { door: systemNames.door, doubleDoor: systemNames.doubleDoor }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (name: string) => String(data.get(name) ?? '').trim()
    const next: Design = bindDesign({ ...initial, code: read('code'), quantity: Number(read('quantity')),
      name: read('name'), location: read('location'), floor: read('floor'), notes: read('notes'), glass, system, hinge,
      panelCount: system === 'slider3' && initial.system !== 'slider3' ? Math.max(3, initial.panelCount) : initial.panelCount,
      handle: initial.system === system ? initial.handle : defaultHandle(system),
      ...(initial.system!==system && {picks:undefined,seriesId:undefined}),
      mesh: isSliderSystem(system) && initial.mesh,
      width: parseDimension(read('width')) ?? 0, height: parseDimension(read('height')) ?? 0 },book)
    const problem = itemError(next)
    if (problem) return setError(problem)
    const store = useWorkspace.getState()
    if (adding) store.addItem(next)
    else store.editItem(next)
    close()
  }
  return <form onSubmit={submit} className="form-stack">
    <Heading title={adding ? addLabel : initial.layout ? 'Design details' : door ? 'Door details' : 'Window details'}>
      Use millimetres or enter feet with an f suffix. All systems use sample rules.
      {initial.layout && ' Select an opening in the designer to edit its system and glass.'}
    </Heading>
    <FieldGroup>
      <div className="two-fields">
        {!initial.layout && (door
          ? <Choice<Design['hinge']> label="Hinge side" choices={{ left: 'Left', right: 'Right' }} value={hinge} onChange={setHinge} />
          : <Choice<keyof typeof windowChoices> label="System" choices={windowChoices}
            value={system in windowChoices ? (system as keyof typeof windowChoices) : 'slider'} onChange={setSystem} />)}
        {!initial.layout && door && <Choice<keyof typeof doorChoices> label="Door type" choices={doorChoices}
          value={system === 'doubleDoor' ? 'doubleDoor' : 'door'} onChange={setSystem} />}
        {!initial.layout && !door && sideHinged && <Choice<Design['hinge']> label="Hinge side" choices={{ left: 'Left', right: 'Right' }} value={hinge} onChange={setHinge} />}
        {!initial.layout && <Choice<Design['glass']> label="Glass" choices={componentNames(book,initial,'glass',glassNames)} value={glass} onChange={setGlass} />}
        <TextField label="Code" name="code" defaultValue={initial.code} maxLength={16} required />
        <TextField label="Quantity" name="quantity" type="number" min="1" max="999" defaultValue={initial.quantity} required />
        <TextField label="Location" name="location" defaultValue={initial.location} maxLength={50} />
        <TextField label="Floor" name="floor" defaultValue={initial.floor} maxLength={30} />
        <TextField label="Width" name="width" suffix="mm" defaultValue={initial.width} required />
        <TextField label="Height" name="height" suffix="mm" defaultValue={initial.height} required />
      </div>
      <TextField label="Item name" name="name" defaultValue={initial.name} maxLength={60} />
      <Field><FieldLabel htmlFor="notes">Notes</FieldLabel>
        <Textarea name="notes" id="notes" defaultValue={initial.notes} maxLength={300} />
      </Field>
    </FieldGroup>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <Actions cancel={close} submit={adding ? addLabel : 'Apply'} />
  </form>
}
