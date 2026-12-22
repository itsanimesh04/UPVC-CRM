import Decimal from 'decimal.js'
import { z } from 'zod'
import { formulaExprSchema, formulasSchema } from './formulas'
import {
  baseSystems,
  finishNames,
  glassNames,
  handleNames,
  isDoorSystem,
  isSliderSystem,
  profileNames,
  profileWidth,
  systemFamily,
  systemFrameSlot,
  systems,
  type System,
} from './model'

// An illustrative INR price book, copied into each new quote. Null means unknown.
// Keep existing indices 0..32 untouched so default SL-1xx codes remain stable for fixtures.
export const catalog = {
  frame: { name: 'Two-track frame', unit: 'm', category: 'Profiles' },
  fixedFrame: { name: 'Fixed frame', unit: 'm', category: 'Profiles' },
  doorFrame: { name: 'Door frame', unit: 'm', category: 'Profiles' },
  slim: { name: `${profileNames.slim} sash`, unit: 'm', category: 'Profiles' },
  standard: { name: `${profileNames.standard} sash`, unit: 'm', category: 'Profiles' },
  heavy: { name: `${profileNames.heavy} sash`, unit: 'm', category: 'Profiles' },
  reinforcement: { name: 'Steel insert', unit: 'kg', category: 'Reinforcement' },
  clear: { name: glassNames.clear, unit: 'm²', category: 'Glass' },
  tinted: { name: glassNames.tinted, unit: 'm²', category: 'Glass' },
  frosted: { name: glassNames.frosted, unit: 'm²', category: 'Glass' },
  screw: { name: 'Corner screw', unit: 'pc', category: 'Screws' },
  gasket: { name: 'Glazing seal', unit: 'm', category: 'Gaskets' },
  pull: { name: handleNames.pull, unit: 'pc', category: 'Hardware' },
  latch: { name: handleNames.latch, unit: 'pc', category: 'Hardware' },
  lever: { name: handleNames.lever, unit: 'pc', category: 'Hardware' },
  hinge: { name: 'Door hinge', unit: 'pc', category: 'Hardware' },
  mesh: { name: 'Slider mesh', unit: 'm²', category: 'Hardware' },
  graphite: { name: `${finishNames.graphite} finish`, unit: 'm', category: 'Fabrication' },
  white: { name: `${finishNames.white} finish`, unit: 'm', category: 'Fabrication' },
  silver: { name: `${finishNames.silver} finish`, unit: 'm', category: 'Fabrication' },
  bronze: { name: `${finishNames.bronze} finish`, unit: 'm', category: 'Fabrication' },
  divider: { name: 'Shared divider', unit: 'm', category: 'Profiles' },
  bead: { name: 'Glass bead', unit: 'm', category: 'Profiles' },
  interlock: { name: 'Meeting interlock', unit: 'm', category: 'Profiles' },
  roller: { name: 'Tandem roller', unit: 'pc', category: 'Hardware' },
  rollerScrew: { name: 'Roller screw', unit: 'pc', category: 'Screws' },
  pile: { name: 'Brush seal', unit: 'm', category: 'Gaskets' },
  stop: { name: 'Anti-lift block', unit: 'pc', category: 'Hardware' },
  drain: { name: 'Drain cover', unit: 'pc', category: 'Hardware' },
  anchor: { name: 'Frame anchor', unit: 'pc', category: 'Hardware' },
  silicone: { name: 'Sealant cartridge', unit: 'pc', category: 'Consumables' },
  assembly: { name: 'Workshop assembly', unit: 'pc', category: 'Fabrication' },
  runner: { name: 'Sliding rail', unit: 'm', category: 'Profiles' },
  threeTrackFrame: { name: 'Three-track frame', unit: 'm', category: 'Profiles' },
  casementFrame: { name: 'Casement frame', unit: 'm', category: 'Profiles' },
  awningFrame: { name: 'Ventilator frame', unit: 'm', category: 'Profiles' },
  astragal: { name: 'Meeting astragal', unit: 'm', category: 'Profiles' },
  stay: { name: 'Friction stay', unit: 'pc', category: 'Hardware' },
  flushBolt: { name: 'Flush bolt', unit: 'pc', category: 'Hardware' },
}
export type RateId = keyof typeof catalog
export const rateIds = Object.keys(catalog) as RateId[]
export const rateGroups = [...new Set(rateIds.map((id) => catalog[id].category))].map((category) => ({
  category,
  ids: rateIds.filter((id) => catalog[id].category === category),
}))
export const decimalField = (max: number) =>
  z
    .number()
    .min(0)
    .max(max)
    .refine((n) => new Decimal(n).decimalPlaces() <= 2, 'Use up to two decimal places.')

// Existing v1 quotes predate these materials. Spread stored values last
// so an explicitly unpriced (null) or free (0) material keeps its meaning.
const variantRates = {
  runner: 0, // Included in the sample two-track frame price unless priced separately.
  fixedFrame: 820,
  doorFrame: 1280,
  hinge: 245,
  mesh: 725,
  divider: 760,
  bead: 58,
  interlock: 245,
  roller: 155,
  rollerScrew: 3,
  pile: 21,
  stop: 47,
  drain: 18,
  anchor: 12,
  silicone: 265,
  threeTrackFrame: 1490,
  casementFrame: 980,
  awningFrame: 940,
  astragal: 310,
  stay: 320,
  flushBolt: 480,
}
export const ratesSchema = z.preprocess(
  (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...variantRates, ...raw } : raw),
  z
    .record(z.string().regex(/^(?:[a-zA-Z]+|p-[0-9a-f-]{36})$/), decimalField(1_000_000).nullable())
    .refine((r) => rateIds.every((id) => Object.hasOwn(r, id)), 'Some base rates are absent.'),
)
export type Rates = z.infer<typeof ratesSchema>
export const defaultRates: Rates = {
  ...variantRates,
  frame: 1150,
  slim: 530,
  standard: 625,
  heavy: 790,
  reinforcement: 250,
  clear: 3750,
  tinted: 4350,
  frosted: 4825,
  screw: 4,
  gasket: 50,
  pull: 700,
  latch: 515,
  lever: 865,
  graphite: 75,
  white: 55,
  silver: 65,
  bronze: 100,
  assembly: 2000,
}

const id = z.string().regex(/^[a-z][a-zA-Z0-9-]{0,63}$/)
const name = z.string().trim().min(1, 'Enter a name.').max(72)
const brandSchema = z.object({ id, name })
const seriesSchema = brandSchema.extend({ brandId: id, system: z.enum(systems) })
const partSchema = z.object({
  id,
  slot: z.enum(rateIds),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/, 'Use letters, numbers, hyphens or dots in the code.'),
  name,
  seriesId: z.string(),
  width: z.number().int().min(1).max(110),
  kg: z.number().min(0).max(50),
  priceBy: z.enum(['m', 'kg', 'pc']).optional(),
  insertId: id.optional(),
  count: z.number().int().min(1).max(200),
  stockLength: z.number().int().min(1000).max(12000).optional(),
  cutFormula: formulaExprSchema.optional(),
  qtyFormula: formulaExprSchema.optional(),
})
export type StockPart = z.infer<typeof partSchema>
export function pricingUnit(part: StockPart) {
  return part.priceBy ?? catalog[part.slot].unit
}
export function canChangeUnit(slot: RateId) {
  return catalog[slot].category === 'Profiles' || slot === 'reinforcement'
}
export function acceptsInsert(slot: RateId) {
  return hasWidth(slot) && slot !== 'divider'
}
export type Series = z.infer<typeof seriesSchema>
export type Brand = z.infer<typeof brandSchema>
export const frameSlot = systemFrameSlot
export const profileSlots = ['slim', 'standard', 'heavy'] as const
export const hardwareSlots: RateId[] = ['pull', 'latch', 'lever']
export const glassSlots: RateId[] = ['clear', 'tinted', 'frosted']
export const hasWidth = (slot: RateId) =>
  [
    'frame',
    'threeTrackFrame',
    'fixedFrame',
    'casementFrame',
    'awningFrame',
    'doorFrame',
    'divider',
    'slim',
    'standard',
    'heavy',
  ].includes(slot)
export const hasCount = (slot: RateId) =>
  ['screw', 'roller', 'rollerScrew', 'stop', 'drain', 'anchor', 'hinge', 'stay', 'flushBolt'].includes(slot)

export function supports(slot: RateId, system: System) {
  if (slot === 'frame') return system === 'slider'
  if (slot === 'threeTrackFrame') return system === 'slider3'
  if (['runner', 'mesh', 'roller', 'rollerScrew', 'stop', 'interlock', 'pile'].includes(slot))
    return isSliderSystem(system)
  if (slot === 'doorFrame' || slot === 'hinge') return isDoorSystem(system)
  if (slot === 'astragal' || slot === 'flushBolt') return system === 'doubleDoor'
  if (slot === 'casementFrame') return system === 'casement'
  if (slot === 'awningFrame') return system === 'awning'
  if (slot === 'stay') return system === 'casement' || system === 'awning'
  if (slot === 'fixedFrame') return system === 'fixed'
  if (['slim', 'standard', 'heavy', 'screw', ...hardwareSlots].includes(slot)) return system !== 'fixed'
  return true
}

export function seriesAcceptsSlot(seriesSystem: System, slot: RateId): boolean {
  if (supports(slot, seriesSystem)) return true
  if (seriesSystem === 'slider') return supports(slot, 'slider3')
  if (seriesSystem === 'fixed') return supports(slot, 'casement') || supports(slot, 'awning')
  if (seriesSystem === 'door') return supports(slot, 'doubleDoor')
  return false
}

const legacyOptionalSlots = new Set<RateId>([
  'runner',
  'threeTrackFrame',
  'casementFrame',
  'awningFrame',
  'astragal',
  'stay',
  'flushBolt',
])

const distinct = (values: string[]) => values.length === new Set(values.map((v) => v.toLowerCase())).size
const definitions = z
  .object({
    revision: z.number().int().positive(),
    brands: z.array(brandSchema).min(1),
    series: z.array(seriesSchema).min(1),
    parts: z.array(partSchema).min(1),
    rules: z.object({
      frameTrim: z.number().int().min(0).max(30).default(0),
      overlap: z.number().int().min(0).max(40).default(0),
      glassGap: z.number().int().min(0).max(12).default(0),
      railCount: z.number().int().min(0).max(4).optional(),
      steelTrim: z.number().int().min(0).max(30),
      sealantCoverage: z.number().min(0.1).max(100),
      shared: z.boolean(),
      reinforceFrame: z.boolean(),
      stockLength: z.number().int().min(1000).max(12000).optional(),
      kerf: z.number().int().min(0).max(20).optional(),
      barTrim: z.number().int().min(0).max(200).optional(),
      minOffcut: z.number().int().min(50).max(2000).optional(),
      formulas: formulasSchema,
    }),
  })
  .superRefine((data, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
    for (const collection of [data.brands, data.series, data.parts]) {
      if (!distinct(collection.map((c) => c.id))) issue('Duplicate catalog identifier.')
    }
    if (!distinct(data.brands.map((b) => b.name))) issue('Brand names must be unique.')
    if (!distinct(data.series.map((s) => s.brandId + '-' + s.system + '-' + s.name)))
      issue('Choose a unique series name for this brand and product.')
    if (!distinct(data.parts.map((p) => p.code))) issue('Part codes must be unique.')
    if (data.series.some((s) => !data.brands.some((b) => b.id === s.brandId))) issue('Select a valid brand.')
    if (baseSystems.some((system) => !data.series.some((s) => s.system === system)))
      issue('Provide at least one series per product.')
    if (
      !rateIds.every(
        (slot) =>
          (legacyOptionalSlots.has(slot) &&
            (slot !== 'runner' || data.rules.railCount === undefined) &&
            !data.parts.some((p) => p.id === slot)) ||
          data.parts.some((p) => p.id === slot && !p.seriesId && p.slot === slot),
      )
    )
      issue('Missing base components.')
    for (const p of data.parts) {
      if (p.id !== p.slot && !/^p-[0-9a-f-]{36}$/.test(p.id)) issue('Invalid part identifier.')
      if (p.seriesId && !data.series.some((s) => s.id === p.seriesId && seriesAcceptsSlot(s.system, p.slot)))
        issue('Choose a compatible series for ' + p.code + '.')
      if (p.priceBy && !canChangeUnit(p.slot)) issue('This component has a fixed unit.')
      if (
        p.insertId &&
        (!acceptsInsert(p.slot) ||
          !data.parts.some(
            (i) => i.slot === 'reinforcement' && i.id === p.insertId && (!i.seriesId || i.seriesId === p.seriesId),
          ))
      )
        issue('Choose a compatible insert for ' + p.code + '.')
      if ((p.slot === 'reinforcement' || p.priceBy === 'kg') && !p.kg)
        issue('Set a positive weight per metre for ' + p.code + '.')
      if (hasWidth(p.slot) && p.width < 16) issue('Use a profile face of at least 16 mm.')
    }
  })
const listSchema = z.object({ id, name, rates: ratesSchema })
export const masterSchema = z
  .object({ definitions, lists: z.array(listSchema).min(1), defaultList: id })
  .superRefine(({ definitions, lists, defaultList }, ctx) => {
    if (!distinct(lists.map((l) => l.id)) || !distinct(lists.map((l) => l.name)))
      ctx.addIssue({ code: 'custom', message: 'Price lists must have unique names and IDs.' })
    if (!lists.some((l) => l.id === defaultList))
      ctx.addIssue({ code: 'custom', message: 'Select a default price list.' })
    if (lists.some((l) => definitions.parts.some((p) => !Object.hasOwn(l.rates, p.id))))
      ctx.addIssue({ code: 'custom', message: 'Every part needs a rate field in each list.' })
  })
export type Master = z.infer<typeof masterSchema>
export const bookSchema = z.object({ definitions, listId: id, listName: name })
export type Book = z.infer<typeof bookSchema>

const counts: Partial<Record<RateId, number>> = {
  screw: 16,
  roller: 2,
  rollerScrew: 2,
  drain: 2,
  anchor: 6,
  hinge: 3,
  stay: 2,
  flushBolt: 2,
}
export const defaultWidths: Partial<Record<RateId, number>> = {
  ...profileWidth,
  frame: 42,
  threeTrackFrame: 64,
  fixedFrame: 42,
  casementFrame: 48,
  awningFrame: 44,
  doorFrame: 42,
  divider: 58,
  astragal: 28,
}
const weights: Partial<Record<RateId, number>> = {
  frame: 1.12,
  threeTrackFrame: 1.58,
  fixedFrame: 0.87,
  casementFrame: 1.04,
  awningFrame: 0.95,
  doorFrame: 1.23,
  slim: 0.49,
  standard: 0.67,
  heavy: 0.88,
  reinforcement: 0.5,
  divider: 0.91,
  interlock: 0.36,
  astragal: 0.42,
  bead: 0.12,
  runner: 0.23,
}
const part = (slot: RateId, i: number): StockPart => ({
  id: slot,
  slot,
  code: 'SL-' + (101 + i),
  name: catalog[slot].name,
  seriesId: '',
  width: defaultWidths[slot] ?? 42,
  kg: weights[slot] ?? 0,
  count: counts[slot] ?? 1,
})
const optional: StockPart[] = [
  {
    ...part('frame', 0),
    id: 'p-00000000-0000-4000-8000-000000000001',
    name: 'Deep track',
    code: 'AR-201',
    width: 54,
    kg: 1.38,
    seriesId: 'ridge-slider',
  },
  {
    ...part('reinforcement', 1),
    id: 'p-00000000-0000-4000-8000-000000000002',
    name: 'Box insert',
    code: 'SL-202',
    kg: 0.76,
  },
  { ...part('latch', 2), id: 'p-00000000-0000-4000-8000-000000000003', name: 'Inset latch', code: 'SL-203' },
  { ...part('tinted', 3), id: 'p-00000000-0000-4000-8000-000000000004', name: '8 mm solar grey', code: 'SL-204' },
]
const sampleRates = {
  ...defaultRates,
  ...Object.fromEntries(optional.map((p, i) => [p.id, [1420, 280, 630, 5200][i]])),
}
export const sampleMaster: Master = masterSchema.parse({
  definitions: {
    revision: 1,
    brands: [
      { id: 'grove', name: 'Grove Works' },
      { id: 'ridge', name: 'Ridge Metalworks' },
    ],
    series: ['grove', 'ridge'].flatMap((brandId) =>
      baseSystems.map((system, i) => ({
        id: brandId + '-' + system,
        brandId,
        system,
        name: (brandId === 'grove' ? 'Vale ' : 'Summit ') + ['Slide', 'Light', 'Swing'][i],
      })),
    ),
    parts: [...rateIds.map(part), ...optional],
    rules: { railCount: 2, steelTrim: 24, sealantCoverage: 8, shared: true, reinforceFrame: true },
  },
  lists: [
    { id: 'retail', name: 'Workshop standard', rates: sampleRates },
    {
      id: 'trade',
      name: 'Trade',
      rates: { ...sampleRates, frame: 1025, standard: 575, assembly: 1700, clear: 3520 },
    },
  ],
  defaultList: 'retail',
})
export function snapshot(master: Master, listId = master.defaultList) {
  const list = master.lists.find((l) => l.id === listId)!
  return {
    book: { definitions: structuredClone(master.definitions), listName: list.name, listId },
    rates: { ...list.rates },
  }
}
// Upgrade only the editable master on load. Preserve earlier quote snapshots.
export function currentMaster(master: Master): Master {
  const missing = rateIds.filter((slot) => !master.definitions.parts.some((p) => p.id === slot))
  if (!missing.length && master.definitions.rules.railCount !== undefined) return master
  const codes = new Set(master.definitions.parts.map((p) => p.code.toLowerCase()))
  const addedParts = missing.map((slot) => {
    const added = part(slot, rateIds.indexOf(slot))
    while (codes.has(added.code.toLowerCase())) added.code += 'R'
    codes.add(added.code.toLowerCase())
    return added
  })
  const lists = master.lists.map((l) => {
    const rates = { ...l.rates }
    for (const slot of missing) if (!Object.hasOwn(rates, slot)) rates[slot] = defaultRates[slot]
    return { ...l, rates }
  })
  return {
    ...master,
    definitions: {
      ...master.definitions,
      revision: master.definitions.revision + 1,
      parts: [...master.definitions.parts, ...addedParts],
      rules: { ...master.definitions.rules, railCount: master.definitions.rules.railCount ?? 2 },
    },
    lists,
  }
}

export const sampleBook = snapshot(sampleMaster)
export function seriesOptionsFor(book: Book, system: System) {
  const exact = book.definitions.series.filter((s) => s.system === system)
  if (exact.length) return exact
  const family = systemFamily(system)
  return book.definitions.series.filter((s) => systemFamily(s.system) === family)
}
export function seriesFor(book: Book, system: System, seriesId?: string) {
  const options = seriesOptionsFor(book, system)
  return options.find((s) => s.id === seriesId) ?? options[0]
}
export function partById(book: Book | undefined, id: string): StockPart {
  return book?.definitions.parts.find((p) => p.id === id) ?? part(id as RateId, rateIds.indexOf(id as RateId))
}
export function describePart(book: Book | undefined, id: string) {
  const p = partById(book, id)
  return { ...catalog[p.slot], unit: pricingUnit(p), name: p.name, code: p.code }
}
