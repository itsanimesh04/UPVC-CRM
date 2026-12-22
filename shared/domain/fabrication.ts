import Decimal from 'decimal.js'
import { evaluateFormula, type FormulaScope } from './formulas'
import { getDividers, getOpenings, updateOpening } from './layout'
import {
  doorHingeCount,
  frameInside,
  frameWidth,
  isDoorSystem,
  isSliderSystem,
  panelBoxes,
  panelCountFor,
  profileAt,
  profileWidth,
  sides,
  type Design,
  type Side,
} from './model'
import {
  catalog,
  defaultWidths,
  frameSlot,
  hasWidth,
  partById,
  pricingUnit,
  seriesFor,
  supports,
  type Book,
  type RateId,
  type StockPart,
} from './stock'

export function stockFor(book: Book, design: Design, slot: RateId, key: string = slot) {
  const pick = design.picks?.[key]
  const series = seriesFor(book, design.system, design.seriesId)
  const p =
    pick &&
    book.definitions.parts.find(
      (part) => part.id === pick && part.slot === slot && (!part.seriesId || part.seriesId === series.id),
    )
  return p || partById(book, slot)
}

/** Simple editors use the base options plus the selected variant's display name. */
export function componentNames<T extends Design['glass'] | Design['handle']>(
  book: Book | undefined,
  design: Design,
  key: 'glass' | 'handle',
  names: Record<T, string>,
) {
  if (!book) return names
  const result = { ...names }
  for (const slot of Object.keys(names) as T[]) result[slot] = stockFor(book, design, slot, key).name
  return result
}

// A profile-specific insert wins over a rail override and the opening default.
export function insertFor(book: Book, d: Design, key: string, profile: StockPart) {
  if (profile.insertId) return partById(book, profile.insertId)
  const override = 'steel-' + key
  return stockFor(book, d, 'reinforcement', d.picks?.[override] ? override : 'reinforcement')
}

export function selectionSlot(d: Design, key: string): RateId | undefined {
  if (key.startsWith('steel-')) return 'reinforcement'
  if (key.startsWith('frame-')) return frameSlot[d.system]
  if (key === 'glass' || key === 'handle') return d[key]
  const sash = /^sash-([0-6])-(top|bottom|left|right)$/.exec(key)
  if (sash) return profileAt(d, Number(sash[1]))[sash[2] as Side]
  return Object.hasOwn(catalog, key) ? (key as RateId) : undefined
}

// Rebind copied designs to the destination catalog. Keep the root geometry cache small.
export function bindDesign(design: Design, book?: Book): Design {
  let next = design
  const widths: Record<string, number> = {}
  const hinges: Record<string, number> = {}
  if (book) {
    for (const p of book.definitions.parts) {
      if (p.slot === 'hinge' && p.count !== doorHingeCount) hinges[p.id] = p.count
      if (hasWidth(p.slot) && p.slot === p.id && p.width !== defaultWidths[p.slot]) widths[p.id] = p.width
    }
  }
  for (const { design: d, id } of getOpenings(design)) {
    if (!d.seriesId && !d.picks) continue
    const picks: Record<string, string> = {}
    if (book) {
      for (const [key, pick] of Object.entries(d.picks ?? {})) {
        const slot = selectionSlot(d, key)
        if (!slot || !supports(slot, d.system)) continue
        const p = stockFor(book, d, slot, key)
        if (p.id !== pick || (p.id === slot && !key.startsWith('steel-'))) continue
        if (key.startsWith('steel-')) {
          const rail = key.slice(6),
            role = selectionSlot(d, rail)
          if (!role || stockFor(book, d, role, rail).insertId) continue
        }
        picks[key] = pick
        if (hasWidth(slot)) widths[pick] = p.width
      }
    }
    const seriesId = book && d.seriesId ? seriesFor(book, d.system, d.seriesId).id : undefined
    next = updateOpening(next, id, { picks, seriesId })
  }
  const shared = !!(design.layout && book?.definitions.rules.shared)
  if (!shared) delete widths.divider
  const { shop: _shop, inner: _inner, ...base } = next
  const options = Object.keys(hinges).length ? { hinges } : undefined
  const { overlap, glassGap } = book?.definitions.rules ?? {}
  return shared || overlap || glassGap || options || Object.keys(widths).length
    ? { ...base, shop: { widths, shared, ...options, overlap, glassGap } }
    : base
}

export type Requirement = {
  part: StockPart
  source: string
  quantity: Decimal
  detail: string
  openingId: string
  length?: number
  pieces?: number
  weight?: number
  finish?: Design['finish']
}
const mm = (n: number) => new Decimal(n).toDecimalPlaces(3).toString()
const meters = (n: number) => new Decimal(n).div(1000)
const lengthOf = (side: Side, box: { width: number; height: number }) =>
  ['top', 'bottom'].includes(side) ? box.width : box.height

const finishedSlots = new Set<RateId>([
  'frame',
  'threeTrackFrame',
  'fixedFrame',
  'casementFrame',
  'awningFrame',
  'doorFrame',
  'slim',
  'standard',
  'heavy',
  'divider',
  'bead',
  'astragal',
])

function resolveFormula(
  partExpr: string | undefined,
  ruleExpr: string | undefined,
  vars: Partial<FormulaScope>,
  fallback: number,
  allowZero = false,
): number {
  const expr = partExpr?.trim() || ruleExpr?.trim()
  if (!expr) return fallback
  const value = evaluateFormula(expr, vars)
  if (allowZero ? value < 0 : value <= 0) {
    throw new RangeError('Manufacturing formula leaves invalid or negative material.')
  }
  return value
}

// TODO: confirm cut allowances, meeting rails, seal lengths and fastener counts on a worked job.
// Shared rails follow divider centre lines. An internal edge never receives another outer rail.
export function fabrication(design: Design, book: Book) {
  const item = bindDesign(design, book)
  const result: Requirement[] = []
  const rules = book.definitions.rules
  const formulas = rules.formulas
  let coated = new Decimal(0)

  function linear(
    part: StockPart,
    source: string,
    length: number,
    openingId: string,
    pieces = 1,
    finish?: Design['finish'],
  ) {
    const metres = meters(length).times(pieces)
    const mass = metres.times(part.kg)
    const weight = part.kg ? mass.toDecimalPlaces(4).toNumber() : undefined
    const unit = pricingUnit(part)
    const quantity = unit === 'kg' ? mass : unit === 'pc' ? new Decimal(pieces) : metres
    result.push({
      part,
      source,
      quantity,
      openingId,
      length,
      pieces,
      weight,
      finish: finish ?? (finishedSlots.has(part.slot) ? item.finish : undefined),
      detail: mm(length) + ' mm × ' + pieces,
    })
  }

  for (const [index, opening] of getOpenings(item).entries()) {
    const d = opening.design
    const prefix = item.layout ? 'A' + (index + 1) + ' · ' : ''
    const id = opening.id
    const stock = (slot: RateId, key?: string) => stockFor(book, d, slot, key)
    const inside = frameInside(d)
    const panels = panelBoxes(d)
    const firstBox = panels[0]
    const baseScope: FormulaScope = {
      W: d.width,
      H: d.height,
      INSIDE_W: inside.width,
      INSIDE_H: inside.height,
      SW: firstBox?.sash.width ?? inside.width,
      SH: firstBox?.sash.height ?? inside.height,
      GW: firstBox?.glass.width ?? inside.width,
      GH: firstBox?.glass.height ?? inside.height,
      P: panelCountFor(d),
      Q: item.quantity,
      FRAME_W: stock(frameSlot[d.system]).width || frameWidth,
      SASH_W: profileWidth.standard,
      OVERLAP: rules.overlap ?? 0,
      GLASS_GAP: rules.glassGap ?? 0,
      FRAME_TRIM: rules.frameTrim ?? 0,
      STEEL_TRIM: rules.steelTrim ?? 0,
      CUT: d.width,
      EXPOSED_M: 0,
      SEALANT_COVERAGE: rules.sealantCoverage,
    }

    const add = (slot: RateId, source: string, count: number | Decimal, detail: string, key?: string) => {
      const part = stock(slot, key)
      const quantity = new Decimal(count)
      result.push({
        part,
        source: prefix + source,
        quantity,
        detail,
        openingId: id,
        pieces: catalog[slot].unit === 'pc' ? quantity.toNumber() : undefined,
      })
    }

    function steel(source: string, cut: number, key: string, profile: StockPart, scope: FormulaScope) {
      const insert = insertFor(book, d, key, profile)
      const length = resolveFormula(insert.cutFormula, formulas?.reinforcementCut, { ...scope, CUT: cut }, cut - rules.steelTrim)
      if (length <= 0) throw new RangeError('Steel trim leaves no material.')
      const mass = meters(length).times(insert.kg)
      const unit = pricingUnit(insert)
      const quantity = unit === 'kg' ? mass : unit === 'pc' ? new Decimal(1) : meters(length)
      result.push({
        part: insert,
        source: prefix + source,
        quantity,
        openingId: id,
        length,
        pieces: 1,
        detail: mm(length) + ' mm × ' + insert.kg + ' kg/m',
        weight: mass.toDecimalPlaces(4).toNumber(),
      })
    }

    let exposed = 0
    for (const side of sides) {
      if (d.inner?.includes(side)) continue
      const rawLength = lengthOf(side, d)
      const source = 'Frame · ' + side
      const key = 'frame-' + side
      const profile = stock(frameSlot[d.system], key)
      const sideScope: FormulaScope = { ...baseScope, CUT: rawLength, FRAME_W: profile.width }
      const cut = resolveFormula(profile.cutFormula, formulas?.frameCut, sideScope, rawLength - rules.frameTrim)
      linear(profile, prefix + source, cut, id)
      if (rules.reinforceFrame) steel(source, cut, key, profile, sideScope)
      exposed += cut
    }
    coated = coated.plus(meters(exposed))

    const slider = isSliderSystem(d.system)
    const fixed = d.system === 'fixed'
    const door = isDoorSystem(d.system)
    const doubleDoor = d.system === 'doubleDoor'
    const casementOrAwning = d.system === 'casement' || d.system === 'awning'

    if (slider) {
      const rails =
        d.system === 'slider3'
          ? rules.railCount === 0
            ? 0
            : Math.max(3, rules.railCount ?? 3)
          : rules.railCount ?? 0
      if (rails) linear(stock('runner'), prefix + 'Sliding tracks', inside.width, id, rails)
    }

    for (const [i, { sash, glass }] of panels.entries()) {
      const source = fixed
        ? 'Fixed pane'
        : doubleDoor
          ? i === 0
            ? 'Left door leaf'
            : 'Right door leaf'
          : door
            ? 'Door sash'
            : d.system === 'casement'
              ? 'Casement sash'
              : d.system === 'awning'
                ? 'Awning sash'
                : item.layout || panels.length > 2
                  ? 'Panel ' + (i + 1)
                  : i === 0
                    ? 'Left sash'
                    : 'Right sash'

      const panelScope: FormulaScope = {
        ...baseScope,
        SW: sash.width,
        SH: sash.height,
        GW: glass.width,
        GH: glass.height,
      }

      add(
        d.glass,
        source,
        meters(glass.width).times(meters(glass.height)),
        mm(glass.width) + ' × ' + mm(glass.height) + ' mm',
        'glass',
      )
      const beadPart = stock('bead')
      const beadH = resolveFormula(beadPart.cutFormula, formulas?.beadCut, { ...panelScope, CUT: glass.width }, glass.width)
      const beadV = resolveFormula(beadPart.cutFormula, formulas?.beadCut, { ...panelScope, CUT: glass.height }, glass.height)
      linear(beadPart, prefix + source + ' · horizontal', beadH, id, 2)
      linear(beadPart, prefix + source + ' · vertical', beadV, id, 2)

      const gasketPart = stock('gasket')
      const defaultGasket = meters((glass.width + glass.height) * 2).toNumber()
      const gasketLen = resolveFormula(
        gasketPart.qtyFormula,
        formulas?.gasketLength,
        panelScope,
        defaultGasket,
        true,
      )
      add('gasket', source, gasketLen, 'Glass perimeter')
      if (fixed) continue

      for (const side of sides) {
        const rawCut = lengthOf(side, sash)
        const label = source + ' · ' + side
        const key = 'sash-' + i + '-' + side
        const profile = stock(profileAt(d, i)[side], key)
        const railScope: FormulaScope = { ...panelScope, CUT: rawCut, SASH_W: profile.width }
        const cut = resolveFormula(profile.cutFormula, formulas?.sashCut, railScope, rawCut)
        linear(profile, prefix + label, cut, id)
        steel(label, cut, key, profile, railScope)
        coated = coated.plus(meters(cut))
      }

      const screwPart = stock('screw')
      const screws = resolveFormula(screwPart.qtyFormula, formulas?.screwCount, panelScope, screwPart.count, true)
      add('screw', source, screws, screws + ' per sash')

      const activeDoorLeaf = !doubleDoor || (d.hinge === 'left' ? i === 0 : i === 1)
      if (activeDoorLeaf) {
        const handlePart = stock(d.handle, 'handle')
        const handleQty = resolveFormula(handlePart.qtyFormula, undefined, panelScope, 1, true)
        add(d.handle, source, handleQty, handleQty + ' per sash' + (d.handleFinish ? ' · ' + d.handleFinish : ''), 'handle')
      } else {
        const bolts = stock('flushBolt')
        add('flushBolt', source, bolts.count, bolts.count + ' on inactive leaf')
      }

      if (slider) {
        const rollers = stock('roller').count
        add('roller', source, rollers, rollers + ' per sash')
        add(
          'rollerScrew',
          source,
          stock('rollerScrew').count * rollers,
          stock('rollerScrew').count + ' per roller',
        )
        add('stop', source, stock('stop').count, 'Per sliding sash')
        linear(stock('pile'), prefix + source, sash.height, id, 2)
        if (i > 0) {
          const interlockPart = stock('interlock')
          const interlockLen = resolveFormula(
            interlockPart.cutFormula,
            formulas?.interlockCut,
            { ...panelScope, CUT: sash.height },
            sash.height,
          )
          linear(interlockPart, prefix + source + ' · meeting edge', interlockLen, id, 2)
        }
      } else if (door) {
        const hinges = stock('hinge').count
        const leafSide = doubleDoor ? (i === 0 ? 'left' : 'right') : d.hinge
        add('hinge', source, hinges, hinges + ' on the ' + leafSide + ' side')
        if (doubleDoor && i === 1) {
          const astragalPart = stock('astragal')
          const astragalLen = resolveFormula(
            astragalPart.cutFormula,
            formulas?.interlockCut,
            { ...panelScope, CUT: sash.height },
            sash.height,
          )
          linear(astragalPart, prefix + 'Meeting astragal', astragalLen, id, 1)
        }
      } else if (casementOrAwning) {
        const stays = stock('stay').count
        const location = d.system === 'awning' ? 'top rail' : d.hinge + ' side'
        add('stay', source, stays, stays + ' on the ' + location)
      }
    }

    if (slider && d.mesh) {
      add(
        'mesh',
        'Frame',
        meters(inside.width).times(meters(inside.height)),
        mm(inside.width) + ' × ' + mm(inside.height) + ' mm',
      )
    }

    if (exposed) {
      add('anchor', 'Frame', stock('anchor').count, 'Per exposed module')
      if (!d.inner?.includes('bottom')) add('drain', 'Frame', stock('drain').count, 'Per bottom rail')
      const exposedM = meters(exposed).toNumber()
      const siliconePart = stock('silicone')
      const defaultCartridges = meters(exposed).div(rules.sealantCoverage).ceil().toNumber()
      const cartridges = resolveFormula(
        siliconePart.qtyFormula,
        formulas?.sealantCartridges,
        { ...baseScope, EXPOSED_M: exposedM },
        defaultCartridges,
        true,
      )
      add('silicone', 'Frame', cartridges, rules.sealantCoverage + ' m per cartridge')
    }
    if (!item.shop?.shared || index === 0) add('assembly', 'Workshop', 1, '1 per framed assembly')
  }

  if (item.shop?.shared) {
    for (const [i, divider] of getDividers(item).entries()) {
      const length = divider.axis === 'vertical' ? divider.height : divider.width
      linear(partById(book, 'divider'), 'Divider ' + (i + 1) + ' · ' + divider.axis, length, divider.id)
      coated = coated.plus(meters(length))
    }
  }
  result.push({
    part: partById(book, item.finish),
    source: 'Finish',
    openingId: item.id,
    quantity: coated,
    detail: 'Frame, dividers and sashes',
  })
  return result
}
