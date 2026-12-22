import { describe, expect, it } from 'vitest'
import { makeDesign, priceQuote, snapshot } from '@shared'
import { createWorkspace } from './store'

function memoryStorage() {
  const rows = new Map<string, string>()
  return {
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => { rows.set(key, value) },
  }
}

describe('local quoting workspace', () => {
  it('keeps historical pricing until a user explicitly upgrades a legacy draft', () => {
    const storage = memoryStorage()
    const initial = createWorkspace(storage).getState()
    const key = 'sill.demo.workspace'
    storage.setItem(key, JSON.stringify({
      version: 1, customers: initial.customers,
      quotes: initial.quotes.map(q => ({ ...q, book: undefined })),
    }))
    const state = createWorkspace(storage).getState
    expect(state().storageError).toBeNull()
    expect(priceQuote(state().draft).total).toBe(43575.5)
    state().editQuote({ ...state().draft, ...snapshot(state().master) })
    expect(priceQuote(state().draft).total).toBe(49080.18)
    expect(state().saveMaster(structuredClone(state().master))).toBe(true)
    expect(priceQuote(createWorkspace(storage).getState().draft).total).toBe(43575.5)
    state().undo()
    expect(state().dirty).toBe(false)
    state().redo()
    expect(state().save()).toBe(true)
    expect(priceQuote(createWorkspace(storage).getState().draft).total).toBe(49080.18)
  })

  it('rejects stale master edits without changing the quote or another tab’s price list', () => {
    const storage = memoryStorage()
    const a = createWorkspace(storage).getState
    const b = createWorkspace(storage).getState
    const m = structuredClone(a().master)
    m.lists[0].rates.frame = 1600
    expect(a().saveMaster(m)).toBe(true)
    expect(b().saveMaster(structuredClone(b().master))).toBe(false)
    expect(b().storageError).toMatch(/Another tab/)
    const loaded = createWorkspace(storage).getState()
    expect(loaded.draft.rates.frame).toBe(1150)
    expect(loaded.master.lists[0].rates.frame).toBe(1600)
  })

  it('tracks quote edits separately from selection and maintains a saved undo point', () => {
    const read = createWorkspace(memoryStorage()).getState
    const [, bedroom] = read().draft.items
    read().selectItem(bedroom.id)
    read().editItem({ ...bedroom })
    expect(read().canUndo).toBe(false)
    read().editItem({ ...bedroom, width: 2200 })
    expect(read().dirty).toBe(true)
    expect(read().save()).toBe(true)
    read().undo()
    expect(read().draft.items[1].width).toBe(1500)
    expect(read().dirty).toBe(true)
    read().redo()
    expect(read().draft.items[1].width).toBe(2200)
    expect(read().dirty).toBe(false)
    read().undo()
    read().editItem({ ...bedroom, quantity: 2 })
    expect(read().canRedo).toBe(false)
  })

  it('keeps invalid geometry, duplicate IDs and empty item lists out of history', () => {
    const read = createWorkspace(memoryStorage()).getState
    const [item, other] = read().draft.items
    read().addItem(item)
    read().editItem({ ...item, height: 0 })
    expect(read().dirty).toBe(false)
    read().removeItem(other.id)
    read().removeItem(item.id)
    expect(read().draft.items).toEqual([item])
    read().undo()
    expect(read().dirty).toBe(false)
  })

  it('never persists unsaved quote changes when saving customer details', () => {
    const storage = memoryStorage()
    const read = createWorkspace(storage).getState
    const customer = { id: 'new', name: 'Test customer', email: '', phone: '', address: '' }
    read().addCustomer(customer)
    read().createQuote('New home', customer.id)
    expect(read().draft.number).toBe('QT-0043')
    expect(read().dirty).toBe(true)
    read().updateCustomer({ ...customer, phone: '555' })
    const reopened = createWorkspace(storage).getState()
    expect(reopened.customers.find(c => c.id === customer.id)?.phone).toBe('555')
    expect(reopened.quotes).toHaveLength(3)
    expect(read().save()).toBe(true)
    expect(createWorkspace(storage).getState().draft.title).toBe('New home')
    read().createQuote('New studio', customer.id)
    expect(read().draft.number).toBe('QT-0044')
  })

  it('restores saved items, incomplete rates and per-quote selection across sessions', () => {
    const storage = memoryStorage()
    const read = createWorkspace(storage).getState
    const third = { ...makeDesign('W03'), glass: 'tinted' as const, handle: 'lever' as const }
    read().addItem(third)
    const { draft, quotes } = read()
    read().editQuote({ ...draft, rates: { ...draft.rates, tinted: null } })
    expect(read().save()).toBe(true)
    read().openQuote(quotes[1].id)
    const reopened = createWorkspace(storage).getState
    expect(reopened().draft.id).toBe(quotes[1].id)
    reopened().openQuote(draft.id)
    expect(reopened().activeId).toBe(third.id)
    expect(reopened().draft.items[2]).toEqual(third)
    expect(reopened().draft.rates.tinted).toBeNull()
    expect(reopened().canUndo).toBe(false)
  })

  it('rejects stale writes while preserving the losing draft', () => {
    const storage = memoryStorage()
    const a = createWorkspace(storage).getState
    const b = createWorkspace(storage).getState
    a().editQuote({ ...a().draft, title: 'First tab' })
    b().editQuote({ ...b().draft, title: 'Second tab' })
    expect(a().save()).toBe(true)
    expect(b().save()).toBe(false)
    expect(b().storageError).toMatch(/another tab/i)
    expect(b().dirty).toBe(true)
    expect(b().draft.title).toBe('Second tab')
    expect(createWorkspace(storage).getState().draft.title).toBe('First tab')
  })

  it('preserves the last saved snapshot on storage failure and permits retry', () => {
    const storage = memoryStorage()
    const read = createWorkspace(storage).getState
    read().editQuote({ ...read().draft, title: 'Updated' })
    const write = storage.setItem
    storage.setItem = () => { throw new Error('Quota exceeded') }
    expect(read().save()).toBe(false)
    expect(read().dirty).toBe(true)
    expect(read().quotes[0].title).toBe('Maple Residence')
    storage.setItem = write
    expect(read().save()).toBe(true)
    expect(read().storageError).toBeNull()
    expect(createWorkspace(storage).getState().draft.title).toBe('Updated')
  })

  it('keeps unknown workspace formats intact', () => {
    const storage = memoryStorage()
    const key = 'sill.demo.workspace'
    storage.setItem(key, '{"version":99}')
    const read = createWorkspace(storage).getState
    expect(read().storageError).toBeTruthy()
    expect(read().save()).toBe(false)
    expect(storage.getItem(key)).toBe('{"version":99}')
  })
})
