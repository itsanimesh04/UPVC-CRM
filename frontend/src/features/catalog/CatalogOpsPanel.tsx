import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  bulkEditCatalog,
  catalog,
  exportCatalogCsv,
  exportCatalogJson,
  formatCurrency,
  parseCatalogImport,
  pricingUnit,
  rateGroups,
  type BulkEditPatch,
  type Master,
} from '@shared'
import { useWorkspace } from '@/store'
import { Numeric, Pick } from './UI'

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CatalogOpsPanel({
  master,
  listId,
  onListChange,
  onReplaceMaster,
  onError,
}: {
  master: Master
  listId: string
  onListChange: (id: string) => void
  onReplaceMaster: (next: Master) => void
  onError: (msg: string) => void
}) {
  const currency = useWorkspace((s) => s.business.currency)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [filterCat, setFilterCat] = useState('')
  const [search, setSearch] = useState('')
  const [rateMode, setRateMode] = useState<NonNullable<BulkEditPatch['rateMode']>>('none')
  const [rateValue, setRateValue] = useState<number | null>(null)
  const [unitChange, setUnitChange] = useState<'keep' | 'm' | 'kg' | 'pc'>('keep')
  const [stockLen, setStockLen] = useState<number | null>(null)
  const [importText, setImportText] = useState('')

  const list = master.lists.find((l) => l.id === listId) ?? master.lists[0]
  const visible = master.definitions.parts.filter(
    (p) =>
      (!filterCat || catalog[p.slot].category === filterCat) &&
      [p.code, p.name, catalog[p.slot].name].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const selectedList = visible.filter((p) => selectedIds.has(p.id)).map((p) => p.id)
  const allVisibleChecked = visible.length > 0 && selectedList.length === visible.length
  const preview = importText.trim() ? parseCatalogImport(importText, master, list.id) : null

  function toggleAll(checked: boolean) {
    const next = new Set(selectedIds)
    for (const p of visible) {
      if (checked) next.add(p.id)
      else next.delete(p.id)
    }
    setSelectedIds(next)
  }

  function applyBulk() {
    const patch: BulkEditPatch = {
      rateMode,
      rateValue: rateValue ?? undefined,
      priceBy: unitChange,
      ...(stockLen !== null ? { stockLength: stockLen } : {}),
    }
    const res = bulkEditCatalog(master, [...selectedIds], list.id, patch)
    if (res.error) {
      onError(res.error)
      return
    }
    onReplaceMaster(res.master)
    onError('')
  }

  return (
    <div className="catalog-scroll space-y-5">
      <section className="space-y-3 rounded-lg border p-4">
        <div className="shop-heading">
          <div>
            <h3>Catalog export &amp; import</h3>
            <p className="shop-note">
              Export CSV/JSON for spreadsheet editing, or paste/upload CSV rows to add or update components and{' '}
              <b>{list.name}</b> rates.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadText(`catalog-${list.id}.csv`, '\uFEFF' + exportCatalogCsv(master, list.id), 'text/csv;charset=utf-8')
              }
            >
              <Download />
              Export CSV
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadText('catalog-master.json', exportCatalogJson(master), 'application/json;charset=utf-8')
              }
            >
              <Download />
              Export JSON
            </Button>
          </div>
        </div>
        <div className="shop-form">
          <Pick
            label="Target price list for import & bulk edit"
            value={list.id}
            options={master.lists.map((l) => [l.id, l.name])}
            onChange={onListChange}
          />
          <label className="shop-field">
            <span>Upload CSV or JSON file</span>
            <input
              type="file"
              aria-label="Import catalog file"
              accept=".csv,.json,text/csv,application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                setImportText(await file.text())
              }}
            />
          </label>
        </div>
        <label className="block text-[13px] font-medium">
          Paste CSV or JSON payload
          <textarea
            aria-label="Catalog import text"
            rows={4}
            className="mt-1 w-full rounded-md border border-input bg-white p-2 font-mono text-xs"
            placeholder="code,name,slot,width_mm,kg_per_m,unit,stock_length_mm,rate"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
        </label>
        {preview && (
          <div className="space-y-2 rounded-md border bg-muted p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Preview: <b>{preview.created}</b> new · <b>{preview.updated}</b> updated ·{' '}
                <b>{preview.unchanged}</b> unchanged
              </span>
              {preview.valid && preview.previewMaster && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onReplaceMaster(preview.previewMaster!)
                    setImportText('')
                    onError('')
                  }}
                >
                  <Upload />
                  Apply import
                </Button>
              )}
            </div>
            {preview.errors.length > 0 && (
              <ul role="alert" className="list-disc space-y-1 pl-4 text-destructive">
                {preview.errors.slice(0, 8).map((err, i) => (
                  <li key={i}>
                    {err.row > 0 ? `Row ${err.row}` : 'Catalog'}
                    {err.code ? ` (${err.code})` : ''}: {err.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <div className="shop-heading">
          <div>
            <h3>Bulk edit selected components</h3>
            <p className="shop-note">
              Adjust multiple rates by percentage or flat delta, update stock bar lengths, or change units together.
            </p>
          </div>
          <Button type="button" size="sm" disabled={!selectedIds.size} onClick={applyBulk}>
            Apply to {selectedIds.size} selected
          </Button>
        </div>
        <div className="shop-search">
          <div className="shop-field">
            <label htmlFor="bulk-search">Filter components</label>
            <Input
              id="bulk-search"
              type="search"
              placeholder="Code or name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Pick
            label="Category filter"
            value={filterCat}
            options={[['', 'All categories'], ...rateGroups.map((g): [string, string] => [g.category, g.category])]}
            onChange={setFilterCat}
          />
        </div>
        <div className="shop-form">
          <Pick
            label="Rate adjustment"
            value={rateMode}
            options={[
              ['none', 'No rate change'],
              ['percent', 'Adjust by %'],
              ['delta', 'Add/subtract ₹'],
              ['set', 'Set fixed rate ₹'],
              ['clear', 'Clear rate (mark missing)'],
            ]}
            onChange={(v) => setRateMode(v as NonNullable<BulkEditPatch['rateMode']>)}
          />
          <Numeric
            label={rateMode === 'percent' ? 'Percentage delta' : 'Rate value'}
            value={rateValue}
            min={rateMode === 'percent' || rateMode === 'delta' ? -100000 : 0}
            unit={rateMode === 'percent' ? '%' : '₹'}
            update={setRateValue}
          />
          <Pick
            label="Pricing unit override"
            value={unitChange}
            options={[
              ['keep', 'Keep existing units'],
              ['m', 'Metre (m)'],
              ['kg', 'Kilogram (kg)'],
              ['pc', 'Piece (pc)'],
            ]}
            onChange={(v) => setUnitChange(v as typeof unitChange)}
          />
          <Numeric
            label="Stock bar length override"
            value={stockLen}
            min={1000}
            max={12000}
            step={10}
            unit="mm"
            update={setStockLen}
          />
        </div>
        <div className="max-h-56 overflow-auto rounded-md border">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="p-2">
                  <input
                    type="checkbox"
                    aria-label="Select all visible components"
                    checked={allVisibleChecked}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                </th>
                <th className="p-2">Code</th>
                <th className="p-2">Name</th>
                <th className="p-2">Unit</th>
                <th className="p-2">Stock</th>
                <th className="p-2 text-right">Rate</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.code}`}
                      checked={selectedIds.has(p.id)}
                      onChange={(e) => {
                        const next = new Set(selectedIds)
                        if (e.target.checked) next.add(p.id)
                        else next.delete(p.id)
                        setSelectedIds(next)
                      }}
                    />
                  </td>
                  <td className="p-2 font-mono">{p.code}</td>
                  <td className="p-2">{p.name}</td>
                  <td className="p-2">{pricingUnit(p)}</td>
                  <td className="p-2">{p.stockLength ? p.stockLength + ' mm' : 'Default'}</td>
                  <td className="p-2 text-right tabular-nums">
                    {list.rates[p.id] === null ? 'Missing' : formatCurrency(list.rates[p.id]!, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
