import Decimal from 'decimal.js'
import { formatCsv, parseCsvRows } from './csv'
import {
  acceptsInsert,
  canChangeUnit,
  catalog,
  hasWidth,
  masterSchema,
  pricingUnit,
  seriesAcceptsSlot,
  type Master,
  type RateId,
  type StockPart,
} from './stock'

export type ImportRowError = { row: number; code: string; message: string }

export type CatalogImportPreview = {
  valid: boolean
  created: number
  updated: number
  unchanged: number
  errors: ImportRowError[]
  previewMaster: Master | null
}

export type BulkEditPatch = {
  rateMode?: 'none' | 'set' | 'percent' | 'delta' | 'clear'
  rateValue?: number
  seriesId?: string | null
  priceBy?: StockPart['priceBy'] | 'keep'
  insertId?: string | null
  stockLength?: number | null
  width?: number | null
  kg?: number | null
}

export function exportCatalogCsv(master: Master, listId = master.defaultList): string {
  const list = master.lists.find((l) => l.id === listId) ?? master.lists[0]
  const header = [
    'code',
    'name',
    'slot',
    'category',
    'series',
    'width_mm',
    'kg_per_m',
    'unit',
    'count',
    'stock_length_mm',
    'insert_code',
    'cut_formula',
    'qty_formula',
    'rate',
  ]
  const partsById = new Map(master.definitions.parts.map((p) => [p.id, p]))
  const seriesById = new Map(master.definitions.series.map((s) => [s.id, s]))
  const rows = master.definitions.parts.map((p) => [
    p.code,
    p.name,
    p.slot,
    catalog[p.slot].category,
    p.seriesId ? (seriesById.get(p.seriesId)?.name ?? p.seriesId) : '',
    p.width,
    p.kg,
    pricingUnit(p),
    p.count,
    p.stockLength ?? '',
    p.insertId ? (partsById.get(p.insertId)?.code ?? '') : '',
    p.cutFormula ?? '',
    p.qtyFormula ?? '',
    list.rates[p.id] ?? '',
  ])
  return formatCsv([header, ...rows])
}

export function exportCatalogJson(master: Master): string {
  return JSON.stringify(master, null, 2)
}

function resolveSeriesId(master: Master, rawSeries: string, slot: RateId): string | null {
  const trimmed = rawSeries.trim()
  if (!trimmed) return ''
  const lower = trimmed.toLowerCase()
  const match = master.definitions.series.find(
    (s) => s.id.toLowerCase() === lower || s.name.toLowerCase() === lower,
  )
  if (!match || !seriesAcceptsSlot(match.system, slot)) return null
  return match.id
}

function parseOptionalInt(raw: string): number | undefined | null {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const n = Number(trimmed)
  return Number.isInteger(n) ? n : null
}

function parseOptionalNumber(raw: string): number | undefined | null {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

export function parseCatalogImport(
  rawText: string,
  master: Master,
  targetListId = master.defaultList,
): CatalogImportPreview {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return {
      valid: false,
      created: 0,
      updated: 0,
      unchanged: 0,
      errors: [{ row: 0, code: '', message: 'Paste CSV or JSON catalog data to import.' }],
      previewMaster: null,
    }
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsedJson = JSON.parse(trimmed)
      const checked = masterSchema.safeParse(parsedJson)
      if (!checked.success) {
        return {
          valid: false,
          created: 0,
          updated: 0,
          unchanged: 0,
          errors: checked.error.issues.map((issue) => ({
            row: 0,
            code: issue.path.join('.'),
            message: issue.message,
          })),
          previewMaster: null,
        }
      }
      const next = {
        ...checked.data,
        definitions: { ...checked.data.definitions, revision: master.definitions.revision + 1 },
      }
      return {
        valid: true,
        created: next.definitions.parts.filter(
          (p) => !master.definitions.parts.some((old) => old.code.toLowerCase() === p.code.toLowerCase()),
        ).length,
        updated: next.definitions.parts.filter((p) =>
          master.definitions.parts.some((old) => old.code.toLowerCase() === p.code.toLowerCase()),
        ).length,
        unchanged: 0,
        errors: [],
        previewMaster: next,
      }
    } catch {
      return {
        valid: false,
        created: 0,
        updated: 0,
        unchanged: 0,
        errors: [{ row: 0, code: '', message: 'Invalid JSON catalog document.' }],
        previewMaster: null,
      }
    }
  }

  let grid: string[][]
  try {
    grid = parseCsvRows(trimmed)
  } catch (err) {
    return {
      valid: false,
      created: 0,
      updated: 0,
      unchanged: 0,
      errors: [{ row: 0, code: '', message: err instanceof Error ? err.message : 'Invalid CSV format.' }],
      previewMaster: null,
    }
  }
  if (grid.length < 2) {
    return {
      valid: false,
      created: 0,
      updated: 0,
      unchanged: 0,
      errors: [{ row: 1, code: '', message: 'Include a header row and at least one part row.' }],
      previewMaster: null,
    }
  }

  const headers = grid[0].map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => headers.findIndex((h) => names.includes(h))
  const iCode = col('code', 'part_code', 'part code')
  const iName = col('name', 'part_name', 'part name')
  const iSlot = col('slot', 'type', 'component_type')
  const iSeries = col('series', 'series_id')
  const iWidth = col('width_mm', 'width')
  const iKg = col('kg_per_m', 'kg', 'weight')
  const iUnit = col('unit', 'price_by', 'priceby')
  const iCount = col('count', 'pieces')
  const iStock = col('stock_length_mm', 'stock_length', 'stocklength')
  const iInsert = col('insert_code', 'insert_id', 'insert')
  const iCutFormula = col('cut_formula', 'cutformula')
  const iQtyFormula = col('qty_formula', 'qtyformula')
  const iRate = col('rate', 'price', 'unit_rate')

  if (iCode < 0 || iName < 0) {
    return {
      valid: false,
      created: 0,
      updated: 0,
      unchanged: 0,
      errors: [{ row: 1, code: '', message: 'CSV header must include "code" and "name" columns.' }],
      previewMaster: null,
    }
  }

  const next = structuredClone(master)
  const errors: ImportRowError[] = []
  let created = 0
  let updated = 0
  let unchanged = 0
  const pendingInserts: { row: number; partId: string; insertRef: string }[] = []
  const seenCodes = new Set<string>()

  for (let r = 1; r < grid.length; r++) {
    const line = grid[r]
    const read = (idx: number) => (idx >= 0 ? (line[idx] ?? '').trim() : '')
    const code = read(iCode)
    const name = read(iName)
    const rowNum = r + 1
    if (!code) {
      errors.push({ row: rowNum, code: '', message: 'Part code is required.' })
      continue
    }
    const lowerCode = code.toLowerCase()
    if (seenCodes.has(lowerCode)) {
      errors.push({ row: rowNum, code, message: `Duplicate code "${code}" in import.` })
      continue
    }
    seenCodes.add(lowerCode)

    const existing = next.definitions.parts.find((p) => p.code.toLowerCase() === lowerCode)
    const rawSlot = read(iSlot)
    const slot = (rawSlot || existing?.slot || '') as RateId
    if (!slot || !Object.hasOwn(catalog, slot)) {
      errors.push({ row: rowNum, code, message: `Unknown component slot "${rawSlot}".` })
      continue
    }
    if (existing && rawSlot && rawSlot !== existing.slot && existing.id === existing.slot) {
      errors.push({ row: rowNum, code, message: 'Cannot change slot of a built-in base part.' })
      continue
    }

    const baseTemplate = next.definitions.parts.find((p) => p.id === slot)!
    const seriesVal = iSeries >= 0 ? resolveSeriesId(next, read(iSeries), slot) : (existing?.seriesId ?? '')
    if (seriesVal === null) {
      errors.push({ row: rowNum, code, message: `Incompatible or unknown series "${read(iSeries)}".` })
      continue
    }
    if (existing && existing.id === existing.slot && seriesVal) {
      errors.push({ row: rowNum, code, message: 'Built-in base parts cannot be restricted to one series.' })
      continue
    }

    const width =
      iWidth >= 0 && read(iWidth) ? parseOptionalInt(read(iWidth)) : (existing?.width ?? baseTemplate.width)
    if (width === null || width === undefined || width < 1 || width > 110 || (hasWidth(slot) && width < 16)) {
      errors.push({ row: rowNum, code, message: 'Width must be a whole number (16–110 mm for profiles).' })
      continue
    }

    const kg = iKg >= 0 && read(iKg) ? parseOptionalNumber(read(iKg)) : (existing?.kg ?? baseTemplate.kg)
    if (kg === null || kg === undefined || kg < 0 || kg > 50) {
      errors.push({ row: rowNum, code, message: 'Weight (kg/m) must be between 0 and 50.' })
      continue
    }

    const count =
      iCount >= 0 && read(iCount) ? parseOptionalInt(read(iCount)) : (existing?.count ?? baseTemplate.count)
    if (count === null || count === undefined || count < 1 || count > 200) {
      errors.push({ row: rowNum, code, message: 'Count must be an integer between 1 and 200.' })
      continue
    }

    const rawStock = iStock >= 0 ? read(iStock) : ''
    const stockLength = iStock >= 0 ? (rawStock ? parseOptionalInt(rawStock) : undefined) : existing?.stockLength
    if (stockLength === null || (stockLength !== undefined && (stockLength < 1000 || stockLength > 12000))) {
      errors.push({ row: rowNum, code, message: 'Stock length must be 1000–12000 mm.' })
      continue
    }

    const rawUnit = read(iUnit)
    let priceBy = existing?.priceBy
    if (rawUnit) {
      if (!['m', 'kg', 'pc'].includes(rawUnit)) {
        errors.push({ row: rowNum, code, message: `Invalid pricing unit "${rawUnit}".` })
        continue
      }
      if (rawUnit !== catalog[slot].unit && !canChangeUnit(slot)) {
        errors.push({ row: rowNum, code, message: `Unit for ${slot} is fixed to ${catalog[slot].unit}.` })
        continue
      }
      priceBy = rawUnit === catalog[slot].unit ? undefined : (rawUnit as StockPart['priceBy'])
    }

    const rawRate = iRate >= 0 ? read(iRate) : ''
    let nextRate: number | null | undefined = undefined
    if (iRate >= 0) {
      if (!rawRate) nextRate = null
      else {
        const parsedRate = Number(rawRate)
        if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 1_000_000) {
          errors.push({ row: rowNum, code, message: `Rate "${rawRate}" must be ₹0–₹10,00,000.` })
          continue
        }
        nextRate = new Decimal(parsedRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
      }
    }

    const partId = existing ? existing.id : 'p-' + crypto.randomUUID()
    const cutFormula = iCutFormula >= 0 ? read(iCutFormula) || undefined : existing?.cutFormula
    const qtyFormula = iQtyFormula >= 0 ? read(iQtyFormula) || undefined : existing?.qtyFormula

    const candidate: StockPart = {
      id: partId,
      slot,
      code,
      name: name || existing?.name || catalog[slot].name,
      seriesId: seriesVal,
      width,
      kg,
      count,
      ...(priceBy ? { priceBy } : {}),
      ...(stockLength ? { stockLength } : {}),
      ...(cutFormula ? { cutFormula } : {}),
      ...(qtyFormula ? { qtyFormula } : {}),
      ...(existing?.insertId && iInsert < 0 ? { insertId: existing.insertId } : {}),
    }

    if (iInsert >= 0 && read(iInsert)) {
      pendingInserts.push({ row: rowNum, partId, insertRef: read(iInsert) })
    }

    if (existing) {
      const targetList = next.lists.find((l) => l.id === targetListId)!
      const rateChanged = nextRate !== undefined && targetList.rates[partId] !== nextRate
      const partChanged = JSON.stringify(existing) !== JSON.stringify(candidate)
      Object.assign(existing, candidate)
      if (!existing.priceBy) delete existing.priceBy
      if (!existing.stockLength) delete existing.stockLength
      if (!existing.cutFormula) delete existing.cutFormula
      if (!existing.qtyFormula) delete existing.qtyFormula
      if (!existing.insertId) delete existing.insertId
      if (nextRate !== undefined) targetList.rates[partId] = nextRate
      if (partChanged || rateChanged) updated++
      else unchanged++
    } else {
      next.definitions.parts.push(candidate)
      for (const l of next.lists) {
        l.rates[partId] = l.id === targetListId && nextRate !== undefined ? nextRate : null
      }
      created++
    }
  }

  for (const { row, partId, insertRef } of pendingInserts) {
    const p = next.definitions.parts.find((x) => x.id === partId)
    if (!p) continue
    if (!acceptsInsert(p.slot)) {
      errors.push({ row, code: p.code, message: `${p.slot} does not support a required insert.` })
      continue
    }
    const insert = next.definitions.parts.find(
      (i) =>
        i.slot === 'reinforcement' && (i.code.toLowerCase() === insertRef.toLowerCase() || i.id === insertRef),
    )
    if (!insert) {
      errors.push({ row, code: p.code, message: `Unknown reinforcement insert "${insertRef}".` })
      continue
    }
    p.insertId = insert.id
  }

  if (errors.length) {
    return { valid: false, created, updated, unchanged, errors, previewMaster: null }
  }

  next.definitions.revision = master.definitions.revision + (created > 0 || updated > 0 ? 1 : 0)
  const validated = masterSchema.safeParse(next)
  if (!validated.success) {
    return {
      valid: false,
      created,
      updated,
      unchanged,
      errors: validated.error.issues.map((issue) => ({ row: 0, code: '', message: issue.message })),
      previewMaster: null,
    }
  }
  return { valid: true, created, updated, unchanged, errors: [], previewMaster: validated.data }
}

export function bulkEditCatalog(
  master: Master,
  partIds: string[],
  listId: string,
  patch: BulkEditPatch,
): { master: Master; error?: string } {
  if (!partIds.length) return { master, error: 'Select at least one component first.' }
  const selected = new Set(partIds)
  const next = structuredClone(master)
  const list = next.lists.find((l) => l.id === listId)
  if (!list) return { master, error: 'Select a valid price list.' }

  for (const part of next.definitions.parts) {
    if (!selected.has(part.id)) continue
    if (patch.seriesId !== undefined && part.id !== part.slot) {
      part.seriesId = patch.seriesId ?? ''
    }
    if (patch.priceBy && patch.priceBy !== 'keep' && canChangeUnit(part.slot)) {
      const nextUnit = patch.priceBy === catalog[part.slot].unit ? undefined : patch.priceBy
      if (nextUnit !== part.priceBy) {
        part.priceBy = nextUnit
        for (const l of next.lists) l.rates[part.id] = null
      }
    }
    if (patch.insertId !== undefined && acceptsInsert(part.slot)) {
      part.insertId = patch.insertId || undefined
    }
    if (patch.stockLength !== undefined) {
      part.stockLength = patch.stockLength ?? undefined
    }
    if (patch.width !== undefined && patch.width !== null && hasWidth(part.slot)) {
      part.width = patch.width
    }
    if (
      patch.kg !== undefined &&
      patch.kg !== null &&
      (catalog[part.slot].category === 'Profiles' || part.slot === 'reinforcement')
    ) {
      part.kg = patch.kg
    }
    if (patch.rateMode && patch.rateMode !== 'none') {
      const current = list.rates[part.id]
      if (patch.rateMode === 'clear') {
        list.rates[part.id] = null
      } else if (patch.rateMode === 'set' && patch.rateValue !== undefined) {
        list.rates[part.id] = new Decimal(patch.rateValue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
      } else if (patch.rateMode === 'percent' && patch.rateValue !== undefined && current !== null) {
        const factor = new Decimal(1).plus(new Decimal(patch.rateValue).div(100))
        const updated = new Decimal(current).times(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        list.rates[part.id] = Decimal.max(0, Decimal.min(1_000_000, updated)).toNumber()
      } else if (patch.rateMode === 'delta' && patch.rateValue !== undefined && current !== null) {
        const updated = new Decimal(current).plus(patch.rateValue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        list.rates[part.id] = Decimal.max(0, Decimal.min(1_000_000, updated)).toNumber()
      }
    }
  }

  const parsed = masterSchema.safeParse({
    ...next,
    definitions: { ...next.definitions, revision: master.definitions.revision + 1 },
  })
  if (!parsed.success) return { master, error: parsed.error.issues[0].message }
  return { master: parsed.data }
}
