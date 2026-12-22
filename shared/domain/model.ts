import Decimal from 'decimal.js'
import { z } from 'zod'
import { getOpenings, measureLayout } from './layout'
import type { Rect } from './layout'

// TODO: confirm door behavior, other shapes, system compatibility and how edits propagate between panels.
export const baseSystems = ['slider', 'fixed', 'door'] as const
export const systems = ['slider', 'slider3', 'fixed', 'casement', 'awning', 'door', 'doubleDoor'] as const
export type System = (typeof systems)[number]
export const systemNames: Record<System, string> = {
  slider: 'Two-track slider',
  slider3: 'Three-track slider',
  fixed: 'Fixed window',
  casement: 'Casement window',
  awning: 'Top-hung awning',
  door: 'Hinged door',
  doubleDoor: 'Double hinged door',
}
export const panels = ['left', 'right'] as const
export const sides = ['top', 'bottom', 'left', 'right'] as const
export const profiles = ['slim', 'standard', 'heavy'] as const
const profile = z.enum(profiles)
const glass = z.enum(['clear', 'tinted', 'frosted'])
const handle = z.enum(['pull', 'latch', 'lever'])
const finish = z.enum(['graphite', 'white', 'silver', 'bronze'])

export type Panel = (typeof panels)[number]
export type Side = (typeof sides)[number]
export type Profile = z.infer<typeof profile>
export type Glass = z.infer<typeof glass>
export type Handle = z.infer<typeof handle>
export type Finish = z.infer<typeof finish>

export const profileNames = { slim: 'Slim', standard: 'Standard', heavy: 'Heavy' }
export const glassNames = { clear: '6 mm clear', tinted: '6 mm tinted', frosted: '6 mm frosted' }
export const handleNames = { pull: 'Pull handle', latch: 'Flush latch', lever: 'Lever handle' }
export const finishNames = { graphite: 'Graphite', white: 'White', silver: 'Silver', bronze: 'Bronze' }

// TODO: confirm cut allowances, overlaps, glass clearances, weight conversions and hardware quantities.
// Synthetic demo systems. All measurements are in millimetres.
export const frameWidth = 42
export const profileWidth = { slim: 28, standard: 40, heavy: 52 }
export const reinforcementKgPerM = { slim: 0.38, standard: 0.5, heavy: 0.68 }
// TODO: confirm hinge count and load limits before using real door hardware.
export const doorHingeCount = 3

export const systemFrameSlot = {
  slider: 'frame',
  slider3: 'threeTrackFrame',
  fixed: 'fixedFrame',
  casement: 'casementFrame',
  awning: 'awningFrame',
  door: 'doorFrame',
  doubleDoor: 'doorFrame',
} as const

export function isSliderSystem(system: System): boolean {
  return system === 'slider' || system === 'slider3'
}

export function isDoorSystem(system: System): boolean {
  return system === 'door' || system === 'doubleDoor'
}

export function isHingedSideSystem(system: System): boolean {
  return system === 'door' || system === 'casement'
}

export function isMultiLeafSystem(system: System): boolean {
  return isSliderSystem(system) || system === 'doubleDoor'
}

export function systemFamily(system: System): (typeof baseSystems)[number] {
  if (isSliderSystem(system)) return 'slider'
  if (isDoorSystem(system)) return 'door'
  return 'fixed'
}

export function defaultHandle(system: System): Handle {
  if (system === 'door' || system === 'doubleDoor' || system === 'casement') return 'lever'
  if (system === 'awning') return 'latch'
  return 'pull'
}

// TODO: confirm customer creation fields, project-to-quote relationships, status transitions and role permissions.
export const customerSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, 'Enter a customer name.'),
  phone: z.string(),
  email: z.union([z.literal(''), z.email()]),
  address: z.string(),
  gstin: z.string().max(32).optional(),
  notes: z.string().max(400).optional(),
})
export type Customer = z.infer<typeof customerSchema>

const wholeNumber = (label: string, min: number, max: number) =>
  z.number().refine(
    (n) => Number.isInteger(n) && n >= min && n <= max,
    `${label} must be a whole number between ${min} and ${max}.`,
  )

export const frameBounds = { minWidth: 600, maxWidth: 6000, minHeight: 400, maxHeight: 3500 }

const railProfiles = z.record(z.enum(sides), profile)
const openingSettings = {
  seriesId: z.string().optional(),
  picks: z.record(z.string().regex(/^[a-zA-Z0-9-]+$/), z.string().min(1)).optional(),
  handleFinish: finish.optional(),
  system: z.enum(systems),
  panelCount: wholeNumber('Slider panels', 2, 7),
  mesh: z.boolean(),
  hinge: z.enum(panels),
  glass,
  handle,
  profiles: z.record(z.enum(panels), railProfiles),
  middleProfiles: z.array(railProfiles).max(5).optional(),
}
const openingSchema = z.object({
  kind: z.literal('opening'),
  id: z.string().min(1),
  ...openingSettings,
})

export type Axis = 'vertical' | 'horizontal'
export type OpeningNode = z.infer<typeof openingSchema>
export type LayoutNode =
  | OpeningNode
  | {
      kind: 'split'
      id: string
      axis: Axis
      ratio: number
      first: LayoutNode
      second: LayoutNode
    }

// Bound recursion before parsing saved input, including cyclic or over-deep trees.
export const maxLayoutDepth = 6
function layoutSchema(depth: number): z.ZodType<LayoutNode> {
  if (depth === 0) return openingSchema
  const branch = layoutSchema(depth - 1)
  return z.discriminatedUnion('kind', [
    openingSchema,
    z.object({
      kind: z.literal('split'),
      id: z.string().min(1),
      axis: z.enum(['vertical', 'horizontal']),
      ratio: z.number().gt(0, 'Divider must be inside the opening.').lt(1, 'Divider must be inside the opening.'),
      first: branch,
      second: branch,
    }),
  ])
}

const designDocument = z.object({
  // Derived from the quote's catalog snapshot. Inner edges use half a shared profile.
  shop: z
    .object({
      overlap: z.number().int().min(0).max(40).optional(),
      glassGap: z.number().int().min(0).max(12).optional(),
      hinges: z.record(z.string(), z.number().int().min(1).max(200)).optional(),
      widths: z.record(z.string(), z.number().min(16).max(110)),
      shared: z.boolean(),
    })
    .optional(),
  inner: z.array(z.enum(sides)).optional(),
  id: z.string().min(1),
  code: z.string().trim().min(1, 'Enter an item code.'),
  name: z.string().default(''),
  ...openingSettings,
  system: openingSettings.system.default('slider'),
  hinge: openingSettings.hinge.default('left'),
  panelCount: openingSettings.panelCount.default(2),
  mesh: openingSettings.mesh.default(false),
  layout: layoutSchema(maxLayoutDepth).optional(),
  location: z.string(),
  quantity: wholeNumber('Quantity', 1, 999),
  width: wholeNumber('Width (mm)', frameBounds.minWidth, frameBounds.maxWidth),
  height: wholeNumber('Height (mm)', frameBounds.minHeight, frameBounds.maxHeight),
  finish,
  floor: z.string(),
  notes: z.string(),
})
export type Design = z.infer<typeof designDocument>
export const maxOpenings = 16
export const minOpeningSize = 300
function validateLayout(design: Design): string | null {
  const { openings, dividers } = measureLayout(design)
  if (openings.length > maxOpenings) return `Choose at most ${maxOpenings} openings.`
  const ids = [...openings, ...dividers].map((node) => node.id)
  if (new Set(ids).size !== ids.length) return 'Every opening and divider needs its own ID.'
  for (const [index, opening] of openings.entries()) {
    if (opening.width < minOpeningSize || opening.height < minOpeningSize) {
      return `Opening A${index + 1} must be at least ${minOpeningSize} mm wide and tall.`
    }
    if (
      panelBoxes(opening.design).some(
        ({ glass, sash }) =>
          glass.width <= 0 ||
          glass.height <= 0 ||
          (isSliderSystem(opening.design.system) && sash.width <= (design.shop?.overlap ?? 0)),
      )
    ) {
      return `Opening A${index + 1} has no glass clearance. Enlarge the opening or reduce the panel count.`
    }
  }
  return null
}

export const designSchema = designDocument.superRefine((design, context) => {
  const error = validateLayout(design)
  if (error) context.addIssue({ code: 'custom', message: error })
})

export function makeDesign(code: string, system: System = 'slider'): Design {
  const standard = { top: 'standard', bottom: 'standard', left: 'standard', right: 'standard' } as const
  const defaultSizes: Record<System, { width: number; height: number; panelCount: number }> = {
    slider: { width: 1800, height: 1200, panelCount: 2 },
    slider3: { width: 2400, height: 1200, panelCount: 3 },
    fixed: { width: 1800, height: 1200, panelCount: 2 },
    casement: { width: 750, height: 1200, panelCount: 2 },
    awning: { width: 900, height: 600, panelCount: 2 },
    door: { width: 900, height: 2100, panelCount: 2 },
    doubleDoor: { width: 1800, height: 2100, panelCount: 2 },
  }
  const { width, height, panelCount } = defaultSizes[system]
  return {
    id: crypto.randomUUID(),
    code,
    name: '',
    system,
    hinge: 'left',
    location: '',
    floor: '',
    notes: '',
    panelCount,
    mesh: false,
    quantity: 1,
    width,
    height,
    glass: 'clear',
    handle: defaultHandle(system),
    finish: 'graphite',
    profiles: { left: { ...standard }, right: { ...standard } },
  }
}

export function validateDesign(design: Design): string | null {
  const result = designSchema.safeParse(design)
  return result.success ? null : result.error.issues[0].message
}

// TODO: confirm precision and why dimensions differ before and after reopening.
// Round only at entry. Half-millimetres from splitting a design are retained.
export function parseDimension(value: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*(mm|ft?|')?$/i.exec(value.trim())
  if (!match) return null
  const unit = match[2]?.toLowerCase() ?? 'mm'
  const mm = new Decimal(match[1]).times(unit === 'mm' ? 1 : 304.8).round().toNumber()
  return Number.isSafeInteger(mm) && mm > 0 ? mm : null
}

export function panelCountFor(design: Pick<Design, 'system' | 'panelCount'>): number {
  if (isSliderSystem(design.system)) return design.panelCount
  if (design.system === 'doubleDoor') return 2
  return 1
}

export function designPanels(design: Design): readonly Panel[] {
  return isMultiLeafSystem(design.system) ? panels : ['left']
}

export type PanelBox = { panel: Panel; sash: Rect; glass: Rect }

export function hingeCount(design: Design) {
  return design.shop?.hinges?.[design.picks?.hinge ?? 'hinge'] ?? doorHingeCount
}

export function frameInside(design: Design) {
  const slot = systemFrameSlot[design.system]
  const edge = (side: Side) =>
    design.inner?.includes(side)
      ? (design.shop?.widths.divider ?? 58) / 2
      : design.shop?.widths[design.picks?.['frame-' + side] ?? slot] ?? frameWidth
  const x = edge('left'),
    y = edge('top')
  return { x, y, width: design.width - x - edge('right'), height: design.height - y - edge('bottom') }
}

/** Preserve endpoint settings when changing panel count. Interior sashes default to the first. */
export function profileAt(design: Design, index: number): Design['profiles']['left'] {
  const count = panelCountFor(design)
  if (count <= 1 || index === 0) return design.profiles.left
  if (index === count - 1) return design.profiles.right
  return design.middleProfiles?.[index - 1] ?? design.profiles.left
}

/** Rectangles use the top left of the outer frame as the origin. */
// TODO: confirm cut allowances, overlaps, glass clearances, panel propagation and system deductions.
export function panelBoxes(design: Design): PanelBox[] {
  const count = panelCountFor(design)
  if (!Number.isInteger(count) || count < 1 || count > 7) return []
  const box = frameInside(design)
  const overlap = isSliderSystem(design.system) && count > 1 ? design.shop?.overlap ?? 0 : 0
  const gap = design.shop?.glassGap ?? 0
  const width = (box.width + overlap * (count - 1)) / count
  return Array.from({ length: count }, (_, i) => {
    const panel = i > 0 && i === count - 1 ? 'right' : 'left'
    const sash = {
      x: box.x + i * (width - overlap),
      y: box.y,
      width,
      height: box.height,
    }
    // Fixed glazing fills the opening directly. There is no separate sash.
    if (design.system === 'fixed')
      return {
        panel,
        sash,
        glass: { x: sash.x + gap, y: sash.y + gap, width: width - 2 * gap, height: sash.height - 2 * gap },
      }
    const rails = profileAt(design, i)
    const size = (side: Side) =>
      gap + (design.shop?.widths[design.picks?.['sash-' + i + '-' + side] ?? rails[side]] ?? profileWidth[rails[side]])
    const glass = {
      x: sash.x + size('left'),
      y: sash.y + size('top'),
      width: sash.width - size('left') - size('right'),
      height: sash.height - size('top') - size('bottom'),
    }
    return { panel, sash, glass }
  })
}

export function panelGeometry(design: Design, panel: Panel) {
  const boxes = panelBoxes(design)
  const { sash, glass } = boxes[panel === 'right' ? boxes.length - 1 : 0]
  return { sash, glass }
}

export function designLabel(design: Design): string {
  if (design.layout) return `${getOpenings(design).length} openings`
  if (design.system === 'slider') {
    const slider = design.panelCount === 2 ? systemNames.slider : `${design.panelCount}-panel slider`
    return design.mesh ? `${slider} + mesh` : slider
  }
  if (design.system === 'slider3') {
    const slider = design.panelCount === 3 ? systemNames.slider3 : `${design.panelCount}-panel 3-track slider`
    return design.mesh ? `${slider} + mesh` : slider
  }
  return systemNames[design.system]
}

export function designGlassSummary(design: Design): string {
  return [...new Set(getOpenings(design).map((o) => glassNames[o.design.glass]))].join(' · ')
}
