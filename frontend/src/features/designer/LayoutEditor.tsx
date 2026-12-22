import { useMemo, useState } from 'react'
import { Columns2, Rows2 } from 'lucide-react'
import { Heading, TextField } from '@/components/controls'
import { Button } from '@/components/ui/button'
import {
  bindDesign,
  defaultHandle,
  formatCurrency,
  getDividers,
  getOpenings,
  isHingedSideSystem,
  isSliderSystem,
  mergeDivider,
  minOpeningSize,
  parseDimension,
  priceItem,
  resizeDivider,
  splitOpening,
  systemNames,
  updateOpening,
  validateDesign,
  type Axis,
  type Design,
  type Opening,
  type System,
} from '@shared'
import { useWorkspace } from '@/store'
import { WindowDrawing } from './WindowDrawing'

export type LayoutAction = { kind: 'templates' } | { kind: 'split'; axis: Axis } | { kind: 'divider'; id: string }
interface Props {
  design: Design
  opening: Opening
  action: LayoutAction
  close(): void
  select(id: string): void
}

function LayoutTotal({
  design,
  cancel,
  submit,
  apply,
}: {
  design: Design
  cancel(): void
  submit: string
  apply(): void
}) {
  const { rates, book } = useWorkspace((s) => s.draft)
  const currency = useWorkspace((s) => s.business.currency)
  const error = validateDesign(design)
  const price = error ? null : priceItem(design, rates, book)
  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {price && (
          <p className="mr-auto font-medium tabular-nums" aria-live="polite">
            {price.missing.length ? 'Partial total' : 'Item total'} · {formatCurrency(price.total, currency)}
          </p>
        )}
        <Button variant="outline" type="button" onClick={cancel}>
          Cancel
        </Button>
        <Button type="button" disabled={!!error} onClick={apply}>
          {submit}
        </Button>
      </div>
    </div>
  )
}

const layouts: { system: System; panelCount: number; name: string }[] = [
  { system: 'fixed', panelCount: 2, name: 'Fixed window' },
  { system: 'casement', panelCount: 2, name: 'Casement window' },
  { system: 'awning', panelCount: 2, name: 'Top-hung awning' },
  { system: 'door', panelCount: 2, name: 'Hinged door' },
  { system: 'doubleDoor', panelCount: 2, name: 'Double hinged door' },
  { system: 'slider3', panelCount: 3, name: '3-panel 3-track slider' },
  ...[2, 3, 4, 5, 6, 7].map((panelCount) => ({
    system: 'slider' as const,
    panelCount,
    name: panelCount + '-panel slider',
  })),
]

function Templates({ design, opening, close }: Omit<Props, 'action' | 'select'>) {
  const edit = useWorkspace((s) => s.editItem)
  const current = opening.design
  const [choice, setChoice] = useState({ system: current.system, panelCount: current.panelCount })
  const [mesh, setMesh] = useState(current.mesh)
  const [hinge, setHinge] = useState(current.hinge)
  const slider = isSliderSystem(choice.system)
  const sideHinged = isHingedSideSystem(choice.system) || choice.system === 'doubleDoor'
  const book = useWorkspace((s) => s.draft.book)
  const next = bindDesign(
    updateOpening(design, opening.id, {
      ...choice,
      mesh: slider && mesh,
      hinge,
      handle: current.system === choice.system ? current.handle : defaultHandle(choice.system),
    }),
    book,
  )
  const index = getOpenings(design).findIndex((o) => o.id === opening.id) + 1
  return (
    <>
      <Heading title="Opening templates">
        {design.code} · {design.layout && 'Opening A' + index + ' · '}
        {opening.width} × {opening.height} mm. Choose a layout for this opening. Dimensions stay the same.
      </Heading>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {layouts.map((layout) => {
          const active =
            layout.system === choice.system && (!slider || layout.panelCount === choice.panelCount)
          const sample = {
            ...current,
            shop: undefined,
            inner: undefined,
            picks: undefined,
            system: layout.system,
            panelCount: layout.panelCount,
            hinge,
            handle: defaultHandle(layout.system),
            mesh: isSliderSystem(layout.system) && mesh,
            width: layout.system === 'door' ? 900 : layout.system === 'awning' ? 1200 : 1800,
            height: layout.system === 'door' || layout.system === 'doubleDoor' ? 2100 : layout.system === 'awning' ? 800 : 1200,
          }
          return (
            <button
              key={layout.name}
              type="button"
              aria-label={layout.name}
              aria-pressed={active}
              className="rounded-lg border p-2 text-xs font-medium hover:bg-muted aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onClick={() => setChoice({ system: layout.system, panelCount: layout.panelCount })}
            >
              <div className="mb-2 h-16" aria-hidden>
                <WindowDrawing design={sample} mode="thumbnail" />
              </div>
              {layout.name}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-[13px]">
        <p>
          Suggested system · <strong>{systemNames[choice.system]}</strong>
        </p>
        {slider && (
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={mesh}
              onChange={(e) => setMesh(e.target.checked)}
            />
            Insect mesh
          </label>
        )}
        {sideHinged && (
          <select
            aria-label="Hinge side"
            className="filter-customer bg-white"
            value={hinge}
            onChange={(e) => setHinge(e.target.value === 'left' ? 'left' : 'right')}
          >
            <option value="left">{choice.system === 'doubleDoor' ? 'Left active leaf' : 'Left hinges'}</option>
            <option value="right">{choice.system === 'doubleDoor' ? 'Right active leaf' : 'Right hinges'}</option>
          </select>
        )}
      </div>
      <LayoutTotal design={next} submit="Apply template" cancel={close} apply={() => { edit(next); close() }} />
    </>
  )
}

function DividerEditor({
  design,
  opening,
  action,
  close,
  select,
}: Props & { action: Exclude<LayoutAction, { kind: 'templates' }> }) {
  const edit = useWorkspace((s) => s.editItem)
  const book = useWorkspace((s) => s.draft.book)
  const shared = book?.definitions.rules.shared
  const existing = action.kind === 'divider'
  const divider = existing ? getDividers(design).find((d) => d.id === action.id)! : null
  const area = divider ?? opening
  const [axis, setAxis] = useState(action.kind === 'split' ? action.axis : divider!.axis)
  const vertical = axis === 'vertical'
  const length = vertical ? area.width : area.height
  const [text, setText] = useState(String(Math.round(length * (divider?.ratio ?? 0.5))))
  const [merging, setMerging] = useState(false)
  const offset = parseDimension(text) ?? 0
  const ratio = offset / length
  const validOffset = offset >= minOpeningSize && offset <= length - minOpeningSize
  const next = useMemo(
    () =>
      bindDesign(
        divider
          ? merging
            ? mergeDivider(design, divider.id)
            : resizeDivider(design, divider.id, ratio)
          : splitOpening(design, opening.id, axis, ratio),
        book,
      ),
    [design, divider, opening.id, axis, ratio, merging, book],
  )
  const valid = !validateDesign(next)
  const start = vertical ? 'Left width' : 'Top height'
  const end = vertical ? 'Right width' : 'Bottom height'
  const label = existing ? 'Edit divider' : 'Split opening'
  function apply() {
    const first = getOpenings(next).find((o) => o.x === area.x && o.y === area.y)
    edit(next)
    select(first?.id ?? next.id)
    close()
  }
  return (
    <>
      <Heading title={label}>
        {design.code} · {area.width} × {area.height} mm.{' '}
        {shared ? 'Adjacent sections share a divider.' : 'Each section has its own frame.'}
      </Heading>
      {!existing && (
        <div className="grid grid-cols-2 gap-2">
          {(['vertical', 'horizontal'] as const).map((value) => (
            <Button
              key={value}
              aria-pressed={axis === value}
              variant={axis === value ? 'secondary' : 'outline'}
              onClick={() => {
                setAxis(value)
                setText(String(Math.round((value === 'vertical' ? area.width : area.height) / 2)))
              }}
            >
              {value === 'vertical' ? (
                <>
                  <Columns2 />
                  Vertical
                </>
              ) : (
                <>
                  <Rows2 />
                  Horizontal
                </>
              )}
            </Button>
          ))}
        </div>
      )}
      <div className="h-44 shrink-0 rounded-lg border bg-muted p-3">
        <WindowDrawing design={valid ? next : design} mode="thumbnail" />
      </div>
      {merging ? (
        <p role="alert">
          This removes all divisions inside the selected area and keeps the top-left opening’s settings.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="two-fields">
            <TextField
              label={start}
              suffix="mm"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={16}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && valid) apply()
              }}
            />
            <TextField label={end} suffix="mm" value={validOffset ? length - offset : ''} readOnly />
          </div>
          {length >= 2 * minOpeningSize && (
            <input
              className="w-full accent-primary"
              type="range"
              aria-label="Divider position"
              min={minOpeningSize}
              max={length - minOpeningSize}
              value={offset}
              onChange={(e) => setText(e.target.value)}
            />
          )}
          {length < 2 * minOpeningSize && (
            <p className="text-sm">
              Increase this dimension to at least {2 * minOpeningSize} mm before splitting.
            </p>
          )}
        </div>
      )}
      {existing && (
        <button
          type="button"
          className="self-start text-sm font-medium text-destructive"
          onClick={() => setMerging(!merging)}
        >
          {merging ? 'Keep divider' : 'Remove divider'}
        </button>
      )}
      <LayoutTotal
        design={next}
        submit={merging ? 'Merge openings' : existing ? 'Apply position' : 'Apply split'}
        cancel={close}
        apply={apply}
      />
    </>
  )
}

export function LayoutEditor(props: Props) {
  return props.action.kind === 'templates' ? (
    <Templates design={props.design} opening={props.opening} close={props.close} />
  ) : (
    <DividerEditor {...props} action={props.action} />
  )
}
