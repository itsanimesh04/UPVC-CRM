import { useId, useRef, useState, type PointerEvent } from 'react'
import { Actions, Choice, Heading, TextField } from '@/components/controls'
import {
  bindDesign, defaultHandle, formatCurrency, frameBounds, isSliderSystem, parseDimension, priceItem, systemNames,
  type Design, type System,
} from '@shared'
import { useWorkspace } from '@/store'
import { WindowDrawing } from './WindowDrawing'
import { itemError } from './Inspector'

const { maxWidth, maxHeight } = frameBounds
const snap = (n: number, limit: number) => Math.min(limit, Math.max(0, Math.round(n / 100) * 100))

// Convert pointer events into the drawing's millimetre coordinate system.
function position(event: PointerEvent<SVGSVGElement>) {
  const matrix = event.currentTarget.getScreenCTM()
  if (!matrix) return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return { x: snap(point.x, maxWidth), y: snap(point.y, maxHeight) }
}

export function FrameSketch({ design, close, adding, created }: {
  design: Design; close(): void; adding?: boolean; created?(id: string): void
}) {
  const {rates,book} = useWorkspace(s => s.draft)
  const currency = useWorkspace(s => s.business.currency)
  const editItem = useWorkspace(state => state.editItem)
  const grid = useId()
  const origin = useRef<{ x: number; y: number } | undefined>(undefined)
  const [system, setSystem] = useState(design.system)
  const [size, setSize] = useState(adding ? {width: '', height: ''} :
    { width: String(design.width), height: String(design.height) })
  const [code, setCode] = useState(design.code)
  const [quantity, setQuantity] = useState(String(design.quantity))
  const [name, setName] = useState(design.name)
  const [location, setLocation] = useState(design.location)
  const [submitted, setSubmitted] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [corner, setCorner] = useState<{ x: number; y: number }>()
  const width = parseDimension(size.width) ?? 0
  const height = parseDimension(size.height) ?? 0
  const preview = bindDesign({ ...design, width, height, system,
    ...(design.system !== system && {seriesId:undefined, picks:undefined}), mesh: isSliderSystem(system) && design.mesh,
    panelCount: system === 'slider3' && design.system !== 'slider3' ? Math.max(3, design.panelCount) : design.panelCount,
    code: code.trim(), quantity: Number(quantity), name: name.trim(), location: location.trim(),
    handle: design.system === system ? design.handle : defaultHandle(system) }, book)
  const problem = itemError(preview)
  const cost = problem ? null : priceItem(preview, rates,book)

  function draw(event: PointerEvent<SVGSVGElement>) {
    const start = origin.current
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const end = position(event)
    if (!end || (start.x === end.x && start.y === end.y)) return
    setCorner({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y) })
    setSize({ width: String(Math.abs(end.x - start.x)), height: String(Math.abs(end.y - start.y)) })
  }

  return <form className={adding ? 'new-design' : 'form-stack'} onSubmit={event => {
    event.preventDefault()
    setSubmitted(true)
    if (problem) return
    if (adding) {
      useWorkspace.getState().addItem(preview)
      created?.(preview.id)
      return
    }
    editItem(preview)
    close()
  }}>
    <Heading title={adding ? 'Add design' : 'Draw frame · ' + design.code}>
      Drag between two corners in 100 mm steps or enter exact sizes below in millimetres or feet (8f).
    </Heading>
    <div className={adding ? 'new-design-fields' : 'contents'}>
      {adding && <div className="two-fields">
        <TextField label="Code" value={code} onChange={e => setCode(e.target.value)} maxLength={16} required />
        <TextField label="Quantity" type="number" min="1" max="999" value={quantity} onChange={e => setQuantity(e.target.value)} required />
      </div>}
      <svg viewBox={`0 0 ${maxWidth} ${maxHeight}`} role="img" aria-label="Frame drawing grid"
        className="w-full shrink-0 touch-none rounded-lg border bg-muted select-none cursor-crosshair"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return
          origin.current = position(event)
          setDrawing(true)
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={draw} onPointerUp={draw} onLostPointerCapture={() => { origin.current = undefined; setDrawing(false) }}>
        <defs>
          <pattern id={grid} width="500" height="500" patternUnits="userSpaceOnUse">
            <path d="M500 0H0V500" stroke="#bccadc" strokeWidth="15" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${grid})`} />
        {!size.width && !size.height && <text x="50%" y="50%" textAnchor="middle" fontSize="160" fill="#475569">
          Drag to draw the frame
        </text>}
        {!problem && <svg {...(corner ?? { x: (maxWidth-width)/2, y: (maxHeight-height)/2 })}
          width={width} height={height} pointerEvents="none">
          <WindowDrawing design={preview} mode="thumbnail" />
        </svg>}
      </svg>
      <div className="two-fields">
        <TextField label="Width" suffix="mm" value={size.width} maxLength={16}
          onChange={e => { setCorner(undefined); setSize({ ...size, width: e.target.value }) }} />
        <TextField label="Height" suffix="mm" value={size.height} maxLength={16}
          onChange={e => { setCorner(undefined); setSize({ ...size, height: e.target.value }) }} />
      </div>
      {!design.layout && <Choice<System> label="System" choices={systemNames} value={system} onChange={setSystem} />}
      {adding && <div className="two-fields">
        <TextField label="Item name" value={name} maxLength={60} onChange={e => setName(e.target.value)} />
        <TextField label="Location" value={location} maxLength={50} onChange={e => setLocation(e.target.value)} />
      </div>}
    </div>
    {!drawing && problem && (submitted || (size.width && size.height)) && <p role="alert" className="text-destructive">{problem}</p>}
    <Actions cancel={close} submit={adding ? 'Create design' : 'Apply frame'}>
      {cost && <span className="mr-auto text-sm font-medium" aria-live="polite">
        {cost.missing.length ? 'Partial' : 'Item total'} · {formatCurrency(cost.total, currency)}
      </span>}
    </Actions>
  </form>
}
