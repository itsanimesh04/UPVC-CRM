import {
  cloneDesign, defaultHandle, designGlassSummary, designLabel, finishNames, getOpenings, isDoorSystem, makeDesign,
  stockFor, priceItem, splitOpening, updateOpening,
  type Book, type Design, type Rates,
} from '@shared'

// Keep the example in the library so existing browser quotes never need reseeding.
export function courtyardExample(): Design {
  const frame = { ...makeDesign('EX01','fixed'), name:'Courtyard entrance', width:3000, height:2400 }
  const transom = splitOpening(frame, frame.id, 'horizontal', 400/frame.height)
  const divided = splitOpening(transom, getOpenings(transom)[1].id, 'vertical', 2100/frame.width)
  const [, left, right] = getOpenings(divided)
  const sliding = updateOpening(divided, left.id, {
    system: 'slider', panelCount:3, mesh:true, glass:'tinted',
    middleProfiles: [{ left:'heavy', top:'heavy', bottom:'heavy', right:'heavy' }],
  })
  return updateOpening(sliding, right.id, {system:'door', hinge:'right', handle:defaultHandle('door')})
}

export function galleryRow(item: Design, rates: Rates, book?:Book) {
  const line = priceItem(item, rates,book)
  const unit = item.quantity === 1 ? line.total : priceItem({ ...item, quantity: 1 }, rates,book).total
  const systems = [...new Set(getOpenings(item).map(opening => designLabel(opening.design)))]
  const label = item.layout ? [designLabel(item), ...systems].join(' · ') : designLabel(item)
  const glass = book
    ? [...new Set(getOpenings(item).map(({design})=>stockFor(book,design,design.glass,'glass').name))].join(' · ')
    : designGlassSummary(item)
  const search = [
    item.code, item.name, item.location, item.floor, item.width, item.height, label, glass, finishNames[item.finish],
  ].join(' ').toLowerCase()
  return { item, label, glass, systems, search, unit, total: line.total, partial: line.missing.length > 0 }
}

export type GalleryRow = ReturnType<typeof galleryRow>
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

export function visibleDesigns(rows: GalleryRow[], query: string, filter: string, order: string) {
  const needle = query.trim().toLowerCase()
  const visible = rows.filter(row => row.search.includes(needle) && (
    !filter || (filter === 'missing' && row.partial) ||
    row.systems.some(system => filter === 'system-' + system) || filter === 'finish-' + row.item.finish
  ))
  if (order === 'code') visible.sort((a, b) => collator.compare(a.item.code, b.item.code))
  if (order === 'location') visible.sort((a, b) => collator.compare(a.item.location, b.item.location))
  if (order === 'amount') visible.sort((a, b) => b.total - a.total)
  if (order === 'quantity') visible.sort((a, b) => b.item.quantity - a.item.quantity)
  return visible
}

/** Reorder only the visible positions. A filtered-out design keeps its place in the quotation. */
export function orderDesigns(items: Design[], visible: Design[]) {
  const ids = new Set(visible.map(item => item.id))
  let position = 0
  return items.map(item => ids.has(item.id) ? visible[position++] : item)
}

/** Keep the existing W/D numbering convention and reserve each code within the batch. */
export function copyDesigns(items: Design[], sources: Design[]) {
  const used = new Set(items.map(item => item.code.trim().toUpperCase()))
  const counters = { W: 0, D: 0 }
  return sources.map(source => {
    const prefix = isDoorSystem(source.system) ? 'D' : 'W'
    let code: string
    do {
      code = prefix + String(++counters[prefix]).padStart(2, '0')
    } while (used.has(code))
    used.add(code)
    return cloneDesign(source, code)
  })
}
