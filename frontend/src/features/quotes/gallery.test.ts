import { describe, expect, it } from 'vitest'
import {
  defaultRates, getDividers, getOpenings, makeDesign, priceItem, splitOpening, updateOpening, type Design,
} from '@shared'
import { createWorkspace } from '@/store'
import { copyDesigns, galleryRow, orderDesigns, visibleDesigns } from './gallery'

function mixedDesign() {
  const initial = makeDesign('W01')
  const split = splitOpening(initial, initial.id, 'vertical')
  return updateOpening(split, getOpenings(split)[1].id, { system: 'fixed', glass: 'frosted' })
}

describe('project gallery', () => {
  it('creates independent batch copies, respecting case-insensitive codes and nested IDs', () => {
    const originals = [makeDesign('w01'), makeDesign('W03'), makeDesign('D01', 'door')]
    const source = mixedDesign()
    const copies = copyDesigns(originals, [source, source, originals[2]])
    expect(copies.map(item => item.code)).toEqual(['W02', 'W04', 'D02'])
    const ids = (item: Design) => [item.id, ...getOpenings(item).map(o => o.id), ...getDividers(item).map(d => d.id)]
    expect(ids(copies[0]).some(id => ids(source).includes(id) || ids(copies[1]).includes(id))).toBe(false)
    expect(copies[0].layout).not.toBe(source.layout)
    expect(copies[0].profiles).not.toBe(source.profiles)
    expect(getOpenings(copies[0])[1].design.glass).toBe('frosted')
  })

  it('prices saved designs at the destination rates and flags partial costs', () => {
    const item = { ...makeDesign('D01', 'door'), quantity: 3 }
    const row = galleryRow(item, { ...defaultRates, hinge: 0 })
    expect(row.partial).toBe(false)
    expect(row.unit).toBe(priceItem({ ...item, quantity: 1 }, { ...defaultRates, hinge: 0 }).total)
    expect(row.total).toBe(priceItem(item, { ...defaultRates, hinge: 0 }).total)
    const missing = galleryRow(item, { ...defaultRates, hinge: null })
    expect(visibleDesigns([row, missing], '', 'missing', 'project')).toEqual([missing])
  })

  it('matches individual systems and glass names within a mixed design', () => {
    const row = galleryRow(mixedDesign(), defaultRates)
    const fixed = galleryRow(makeDesign('W02', 'fixed'), defaultRates)
    expect(visibleDesigns([row, fixed], 'FROSTED', 'system-' + fixed.label, 'project')).toEqual([row])
  })

  it('sorts visible positions without changing the draft or moving hidden designs', () => {
    const items = [makeDesign('W10'), makeDesign('D01', 'door'), makeDesign('W2')]
    const rows = items.map(item => galleryRow(item, defaultRates))
    const visible = visibleDesigns(rows, 'W', '', 'code')
    const reordered = orderDesigns(items, visible.map(row => row.item))
    expect(reordered.map(item => item.code)).toEqual(['W2', 'D01', 'W10'])
    expect(items.map(item => item.code)).toEqual(['W10', 'D01', 'W2'])
  })

  it('persists a reordered batch after undo, redo, save and reload', () => {
    const records = new Map<string, string>()
    const storage = {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => { records.set(key, value) },
    }
    const read = createWorkspace(storage).getState
    const { draft } = read()
    const copies = copyDesigns(draft.items, [mixedDesign(), makeDesign('W02')])
    read().editQuote({ ...draft, items: [...draft.items, ...copies] })
    read().undo()
    expect(read().draft.items).toEqual(draft.items)
    read().redo()
    const items = read().draft.items
    const reordered = orderDesigns(items, [items[3], items[0]])
    read().editQuote({ ...read().draft, items: reordered })
    expect(read().save()).toBe(true)
    expect(createWorkspace(storage).getState().draft.items).toEqual(reordered)
  })
})
