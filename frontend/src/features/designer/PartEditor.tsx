import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  bindDesign,
  componentNames,
  defaultHandle,
  finishNames,
  formatCurrency,
  getOpenings,
  glassNames,
  handleNames,
  insertFor,
  isDoorSystem,
  isHingedSideSystem,
  isSliderSystem,
  panelBoxes,
  panelCountFor,
  priceItem,
  profileAt,
  profileNames,
  profileWidth,
  reinforcementKgPerM,
  sides,
  stockFor,
  systemNames,
  updateOpening,
  validateDesign,
  type Design,
  type Panel,
  type Profile,
  type System,
} from '@shared'
import { useWorkspace } from '@/store'
import { WindowDrawing, type Part } from './WindowDrawing'

type Scope = 'side' | Panel | 'both' | 'panel'

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Partial<Record<T, string>>
  value: T | undefined
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value ?? ''} onValueChange={(key) => onChange(key as T)}>
        <SelectTrigger id={id} aria-label={label} className="w-full">
          <SelectValue placeholder="Mixed profiles" />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectGroup>
            {Object.keys(options).map((key) => (
              <SelectItem key={key} value={key}>
                {options[key as T]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

function Preview({ design }: { design: Design }) {
  const boxes = panelBoxes(design)
  const left = boxes[0]
  const dimensions: Record<string, Pick<Design, 'width' | 'height'>> = isSliderSystem(design.system)
    ? {
        'Each panel': left.sash,
        ...Object.fromEntries(
          boxes.map(({ glass }, i) => [
            boxes.length > 2 ? 'Glass ' + (i + 1) : i === 0 ? 'Left glass' : 'Right glass',
            glass,
          ]),
        ),
      }
    : design.system === 'doubleDoor'
      ? {
          Frame: design,
          'Left leaf': left.sash,
          'Right leaf': boxes[1].sash,
          'Left glass': left.glass,
          'Right glass': boxes[1].glass,
        }
      : isDoorSystem(design.system)
        ? { Frame: design, 'Door leaf': left.sash, Glass: left.glass }
        : design.system === 'fixed'
          ? { Frame: design, Glass: left.glass }
          : { Frame: design, Sash: left.sash, Glass: left.glass }
  return (
    <div className="grid shrink-0 items-center gap-4 rounded-lg border bg-muted p-4 sm:grid-cols-2">
      <div className="h-32">
        <WindowDrawing design={design} mode="print" showDimensions={false} />
      </div>
      <dl className="flex flex-col gap-2 text-xs tabular-nums">
        {Object.entries(dimensions).map(([name, box]) => (
          <div key={name} className="flex flex-wrap justify-between gap-1">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="font-medium">
              {+box.width.toFixed(2)} × {+box.height.toFixed(2)} mm
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function PartEditor({
  root,
  design,
  part,
  onClose,
  components,
}: {
  root: Design
  design: Design
  part: Part
  onClose: () => void
  components(): void
}) {
  const { rates, book } = useWorkspace((s) => s.draft)
  const currency = useWorkspace((s) => s.business.currency)
  const editItem = useWorkspace((state) => state.editItem)
  const panel = part.panel ?? 'left'
  const side = part.side ?? 'top'
  // TODO: confirm door behavior, other shapes, system compatibility and how edits propagate between panels.
  const [system, setSystem] = useState(design.system)
  const [mesh, setMesh] = useState(design.mesh)
  const [hinge, setHinge] = useState(design.hinge)
  const [panelCount, setPanelCount] = useState(design.panelCount)
  const editingSystem = part.kind === 'track'
  const slider = isSliderSystem(system)
  const door = isDoorSystem(system)
  const doubleDoor = system === 'doubleDoor'
  const sideHinged = isHingedSideSystem(system) || doubleDoor
  const editingProfile = system !== 'fixed' && (part.kind === 'sash' || editingSystem)
  const [scope, setScope] = useState<Scope>(part.kind === 'sash' ? 'side' : 'both')
  const [profile, setProfile] = useState<Profile>()
  const [glass, setGlass] = useState(design.glass)
  const [handle, setHandle] = useState(design.handle)
  const [finish, setFinish] = useState(design.finish)

  function changeSystem(next: System) {
    setSystem(next)
    setScope('both')
    setProfile(undefined)
    setPanelCount(next === 'slider3' ? Math.max(3, design.panelCount) : design.panelCount)
    setHandle(next === design.system || next === 'fixed' ? design.handle : defaultHandle(next))
  }

  const effectiveCount = panelCountFor({ system, panelCount })
  const multiple = slider && effectiveCount > 2
  const selectedIndex = part.index ?? (panel === 'right' ? effectiveCount - 1 : 0)
  const sashName =
    doubleDoor || slider
      ? multiple
        ? 'Panel ' + (selectedIndex + 1)
        : panel === 'left'
          ? 'Left'
          : 'Right'
      : door
        ? 'Door'
        : system === 'casement'
          ? 'Casement'
          : 'Awning'
  const openingNumber = getOpenings(root).findIndex((o) => o.id === design.id) + 1
  const titles = {
    frame: 'Frame finish',
    glass: 'Glass',
    handle: 'Handle',
    track: 'System settings',
    sash: `${sashName} sash · ${side} side`,
  }
  const description = {
    track: 'Changing the system keeps your frame dimensions.',
    sash: 'Choose a sash profile and where to apply it.',
    frame: 'The finish covers every frame and sash in this design.',
    handle: slider ? 'Changes apply to every panel in this opening.' : 'The handle sits opposite the hinges.',
    glass: slider ? 'Changes apply to every panel in this opening.' : 'Choose the glass for this opening.',
  }
  const scopes: Partial<Record<Scope, string>> = {}
  if (part.kind === 'sash') scopes.side = `${side[0].toUpperCase() + side.slice(1)} side only`
  if (effectiveCount === 1) scopes.left = 'All sides'
  if (multiple) {
    if (!editingSystem) scopes.panel = 'All sides of panel ' + (selectedIndex + 1)
    scopes.both = 'All panels'
  } else if (slider || doubleDoor) {
    if (editingSystem || panel === 'left') scopes.left = 'All sides of left panel'
    if (editingSystem || panel === 'right') scopes.right = 'All sides of right panel'
    scopes.both = 'Both panels'
  }

  // Rebuild from the original on each change so narrowing the scope restores excluded edges.
  const preview = {
    ...design,
    system,
    panelCount: slider ? panelCount : design.panelCount,
    hinge: sideHinged ? hinge : design.hinge,
    glass,
    handle,
    finish,
    mesh: slider && mesh,
  }
  const originals = new Set<Profile>()
  if (editingProfile) {
    const profiles = Array.from({ length: effectiveCount }, (_, i) => ({ ...profileAt(preview, i) }))
    const target = scope === 'left' ? 0 : scope === 'right' ? profiles.length - 1 : selectedIndex
    for (const [index, rails] of profiles.entries()) {
      if (scope !== 'both' && index !== target) continue
      for (const edge of sides) {
        if (scope === 'side' && edge !== side) continue
        originals.add(rails[edge])
        if (profile) rails[edge] = profile
      }
    }
    preview.profiles = {
      left: profiles[0],
      right: effectiveCount > 1 ? profiles[profiles.length - 1] : design.profiles.right,
    }
    if (multiple) preview.middleProfiles = profiles.slice(1, -1)
  }
  const selected = profile ?? (originals.size === 1 ? [...originals][0] : undefined)
  const proposed = bindDesign({ ...updateOpening(root, design.id, preview), finish }, book)
  const actual = getOpenings(proposed).find((o) => o.id === design.id)!.design
  const section = selected && book && stockFor(book, actual, selected, 'sash-' + selectedIndex + '-' + side)
  const error = validateDesign(proposed)
  const cost = error ? null : priceItem(proposed, rates, book)

  return (
    <>
      <DialogHeader className="pr-5">
        <DialogTitle>{titles[part.kind]}</DialogTitle>
        <DialogDescription>
          {design.code} · {root.layout && 'A' + openingNumber + ' · '}
          {description[part.kind]}
        </DialogDescription>
      </DialogHeader>
      {book && (
        <Button variant="outline" size="sm" className="self-start" onClick={components}>
          Advanced components
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : (
        <Preview design={actual} />
      )}
      <FieldGroup className="gap-4">
        {editingSystem && (
          <FieldGroup className={sideHinged ? 'grid gap-4 sm:grid-cols-2' : ''}>
            <Choice label="System" options={systemNames} value={system} onChange={changeSystem} />
            {slider && (
              <label className="flex items-center gap-2 text-sm">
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
              <Choice
                label={doubleDoor ? 'Active leaf' : 'Hinge side'}
                options={{ left: 'Left', right: 'Right' }}
                value={hinge}
                onChange={setHinge}
              />
            )}
          </FieldGroup>
        )}
        {editingProfile && (
          <>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Choice label="Profile" options={profileNames} value={selected} onChange={setProfile} />
              {(door || system === 'casement' || system === 'awning') && editingSystem ? (
                <Choice
                  label="Handle"
                  options={componentNames(book, design, 'handle', handleNames)}
                  value={handle}
                  onChange={setHandle}
                />
              ) : (
                <Choice label="Apply to" options={scopes} value={scope} onChange={setScope} />
              )}
            </FieldGroup>
            <p className="text-[13px] text-muted-foreground">
              {selected
                ? `${section?.width ?? profileWidth[selected]} mm profile · Steel reinforcement ${book && section ? insertFor(book, actual, 'sash-' + selectedIndex + '-' + side, section).kg : reinforcementKgPerM[selected]} kg/m`
                : 'Different profiles in use. Choose one to replace them.'}
            </p>
          </>
        )}
        {part.kind === 'glass' && (
          <Choice
            label="Glass"
            options={componentNames(book, design, 'glass', glassNames)}
            value={glass}
            onChange={setGlass}
          />
        )}
        {part.kind === 'handle' && (
          <Choice
            label="Handle"
            options={componentNames(book, design, 'handle', handleNames)}
            value={handle}
            onChange={setHandle}
          />
        )}
        {part.kind === 'frame' && (
          <Choice label="Frame finish" options={finishNames} value={finish} onChange={setFinish} />
        )}
      </FieldGroup>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        {cost && (
          <div aria-live="polite">
            <p className="text-xs text-muted-foreground">
              {cost.missing.length ? 'Partial total · Missing rates' : 'Item total'} · Qty {design.quantity}
            </p>
            <p className="text-lg font-semibold tabular-nums">{formatCurrency(cost.total, currency)}</p>
          </div>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!!error || (part.kind === 'sash' && !selected)}
            onClick={() => {
              editItem(proposed)
              onClose()
            }}
          >
            Apply
          </Button>
        </div>
      </div>
    </>
  )
}
