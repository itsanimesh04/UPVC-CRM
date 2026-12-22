import { useState } from 'react'
import { Plus, Copy, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Heading, TextField } from '@/components/controls'
import { useWorkspace } from '@/store'
import {
  catalog,
  pricingUnit,
  canChangeUnit,
  acceptsInsert,
  defaultFormulaHints,
  evaluateFormula,
  formatCurrency,
  hasCount,
  hasWidth,
  masterSchema,
  rateGroups,
  rateIds,
  quoteSchema,
  rolePermissions,
  seriesAcceptsSlot,
  snapshot,
  systemNames,
  validateFormula,
  type Formulas,
  type Master,
  type StockPart,
  type RateId,
  type System,
} from '@shared'
import { getCloudBridge } from '@/adapters/cloudBridge'
import { CatalogOpsPanel } from './CatalogOpsPanel'
import { Numeric, PartIcon, Pick, Sections } from './UI'

const tabs = ['Components', 'Brands & systems', 'Price lists', 'Fabrication rules', 'Import & bulk edit'] as const
const canCustomize = (slot: RateId) => slot !== 'divider' && catalog[slot].category !== 'Fabrication'
const key = () => 'p-' + crypto.randomUUID()
const counterLabel = (slot: RateId) =>
  (
    ({
      anchor: 'Anchors per module',
      drain: 'Covers per bottom rail',
      hinge: 'Hinges per door',
      rollerScrew: 'Screws per roller',
    }) as Partial<Record<RateId, string>>
  )[slot] ?? 'Pieces per sash'

export function Catalog({ close }: { close(): void }) {
  const { master, saveMaster, draft, editQuote, role, mode, business } = useWorkspace()
  const currency = business.currency
  const perms = rolePermissions(role)
  const [m, set] = useState(() => structuredClone(master))
  const [tab, change] = useState<(typeof tabs)[number]>('Components')
  const [selected, select] = useState('frame')
  const [listId, chooseList] = useState(m.defaultList)
  const [category, filter] = useState('')
  const [query, search] = useState('')
  const [message, error] = useState('')
  const { parts, brands, series, rules } = m.definitions
  const list = m.lists.find((l) => l.id === listId)!
  const current = parts.find((p) => p.id === selected)!
  function update(fn: (draft: Master) => void) {
    const next = structuredClone(m)
    fn(next)
    set(next)
    error('')
  }
  function edit(changes: Partial<StockPart>) {
    update((next) => Object.assign(next.definitions.parts.find((p) => p.id === selected)!, changes))
  }
  function newPart() {
    const id = key()
    const source = current
    update((next) => {
      next.definitions.parts.push({
        ...source,
        id,
        name: source.name + ' copy',
        code: 'NEW-' + id.slice(2, 8).toUpperCase(),
      })
      for (const l of next.lists) l.rates[id] = l.rates[source.id]
    })
    search('')
    filter('')
    select(id)
  }
  function changeSlot(slot: RateId) {
    update((next) => {
      const p = next.definitions.parts.find((p) => p.id === selected)!
      const template = parts.find((p) => p.id === slot)!
      Object.assign(p, {
        slot,
        seriesId: '',
        count: template.count,
        width: template.width,
        kg: template.kg,
        priceBy: template.priceBy,
        insertId: template.insertId,
      })
      for (const l of next.lists) l.rates[p.id] = l.rates[slot]
    })
  }
  function changeUnit(unit: string) {
    if (unit === pricingUnit(current)) return
    update((next) => {
      const p = next.definitions.parts.find((p) => p.id === selected)!
      p.priceBy = unit as StockPart['priceBy']
      // INR per kg and INR per metre are distinct prices.
      for (const tier of next.lists) tier.rates[selected] = null
    })
  }
  function rate(id: string, n: number | null) {
    update((next) => {
      next.lists.find((l) => l.id === listId)!.rates[id] = n
    })
  }
  function rule(values: Partial<typeof rules>) {
    update((next) => Object.assign(next.definitions.rules, values))
  }
  async function save(use: boolean) {
    if (!perms.canEditCatalog) {
      error('Your role is read-only for catalog definitions.')
      return
    }
    const changed = JSON.stringify(m) !== JSON.stringify(master)
    const parsed = masterSchema.safeParse({
      ...m,
      definitions: { ...m.definitions, revision: master.definitions.revision + Number(changed) },
    })
    if (!parsed.success) {
      error(parsed.error.issues[0].message)
      return
    }
    const next = use ? quoteSchema.safeParse({ ...draft, ...snapshot(parsed.data, listId) }) : null
    if (next && !next.success) {
      error(next.error.issues[0].message)
      return
    }
    const bridge = getCloudBridge()
    if (changed && bridge && mode === 'supabase') {
      try {
        await bridge.saveMaster(parsed.data)
      } catch (err) {
        error(err instanceof Error ? err.message : 'Could not save the catalog.')
        return
      }
    }
    if (changed && !saveMaster(parsed.data)) {
      error(useWorkspace.getState().storageError ?? 'Could not save the catalog.')
      return
    }
    if (next) editQuote(next.data)
    close()
    toast.success(
      next ? 'Catalog applied to draft. Save the quote to keep these prices.' : 'Catalog saved for new quotes',
    )
  }
  const filtered = parts.filter(
    (p) =>
      (!category || catalog[p.slot].category === category) &&
      [p.name, p.code, catalog[p.slot].name].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  const listChooser = (
    <Pick
      label="Master price list"
      value={listId}
      options={m.lists.map((l) => [l.id, l.name])}
      onChange={chooseList}
    />
  )
  const tools = (
    <div className="shop-search">
      <TextField
        label="Search components"
        type="search"
        value={query}
        placeholder="Name or part code"
        onChange={(e) => search(e.target.value)}
      />
      <Pick
        label="Category"
        value={category}
        options={[
          ['', 'All categories'],
          ...rateGroups.map(({ category }): [string, string] => [category, category]),
        ]}
        onChange={filter}
      />
    </div>
  )
  const custom = current.id !== current.slot
  const slot = current.slot
  return (
    <>
      <Heading title="Catalog">
        Sample components and reusable INR price lists · Revision {master.definitions.revision}. Saving updates
        future quotes.{' '}
        {draft.book
          ? 'Applying also reprices this draft.'
          : 'This quote uses legacy pricing. Save & apply to enable Components and recalculate this draft.'}
      </Heading>
      <Sections
        options={tabs}
        value={tab}
        select={(v) => {
          change(v)
          filter('')
          search('')
        }}
      />
      <div className="catalog-content">
        {tab === 'Components' && (
          <div className="catalog-panes">
            <div className="part-list">
              {tools}
              <div className="part-results" role="group" aria-label="Catalog parts">
                {!filtered.length && <p>No matching parts.</p>}
                {filtered.map((p) => (
                  <button type="button" key={p.id} onClick={() => select(p.id)} aria-pressed={selected === p.id}>
                    <PartIcon part={p} />
                    <span className="min-w-0 flex-1">
                      <b>{p.name}</b>
                      <small>
                        {p.code} · {catalog[p.slot].category}
                      </small>
                    </span>
                    <span className="text-right">
                      {list.rates[p.id] === null ? 'Missing' : formatCurrency(list.rates[p.id]!, currency)}
                      <small>per {pricingUnit(p)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="catalog-edit space-y-4">
              <div className="flex items-center gap-3">
                <PartIcon part={current} large />
                <div className="min-w-0 flex-1">
                  <strong className="block wrap-anywhere">{current.name}</strong>
                  <small>
                    {catalog[slot].category} · {current.code}
                  </small>
                </div>
                {canCustomize(slot) && (
                  <Button variant="outline" size="sm" onClick={newPart}>
                    <Plus />
                    New part
                  </Button>
                )}
              </div>
              <div className="shop-form">
                <TextField
                  label="Part name"
                  maxLength={72}
                  value={current.name}
                  onChange={(e) => edit({ name: e.target.value })}
                />
                <TextField
                  label="Part code"
                  maxLength={24}
                  value={current.code}
                  onChange={(e) => edit({ code: e.target.value })}
                />
                <Pick
                  label="Component type"
                  value={slot}
                  disabled={!custom}
                  options={rateIds.filter((id) => !custom || canCustomize(id)).map((id) => [id, catalog[id].name])}
                  onChange={(id) => changeSlot(id as RateId)}
                />
                <Pick
                  label="Compatible series"
                  disabled={!custom}
                  value={current.seriesId}
                  onChange={(seriesId) => edit({ seriesId })}
                  options={[
                    ['', 'All compatible series'],
                    ...series
                      .filter((s) => seriesAcceptsSlot(s.system, slot))
                      .map(
                        (s) =>
                          [
                            s.id,
                            series.some((other) => other.id !== s.id && other.name === s.name)
                              ? s.name + ' · ' + brands.find((b) => b.id === s.brandId)?.name
                              : s.name,
                          ] as [string, string],
                      ),
                  ]}
                />
                {canChangeUnit(slot) && (
                  <Pick
                    label="Pricing unit"
                    value={pricingUnit(current)}
                    options={[
                      ['m', 'Metre (m)'],
                      ['kg', 'Kilogram (kg)'],
                      ['pc', 'Piece (pc)'],
                    ]}
                    onChange={changeUnit}
                  />
                )}
                {acceptsInsert(slot) && (
                  <Pick
                    label="Required insert"
                    value={current.insertId ?? ''}
                    options={[
                      ['', 'Use design selection'],
                      ...parts
                        .filter(
                          (p) => p.slot === 'reinforcement' && (!p.seriesId || p.seriesId === current.seriesId),
                        )
                        .map((p) => [p.id, p.name + ' · ' + p.code] as [string, string]),
                    ]}
                    onChange={(id) => edit({ insertId: id || undefined })}
                  />
                )}
                {hasWidth(slot) && (
                  <Numeric
                    label="Face width"
                    value={current.width || null}
                    min={16}
                    max={110}
                    step={1}
                    unit="mm"
                    update={(v) => edit({ width: v ?? 0 })}
                  />
                )}
                {(catalog[slot].category === 'Profiles' || slot === 'reinforcement') && (
                  <Numeric
                    label="Weight per metre"
                    value={current.kg}
                    max={50}
                    step={0.001}
                    unit="kg/m"
                    update={(v) => edit({ kg: v ?? 0 })}
                  />
                )}
                {hasCount(slot) && (
                  <Numeric
                    label={counterLabel(slot)}
                    value={current.count || null}
                    min={1}
                    max={200}
                    step={1}
                    update={(v) => edit({ count: v ?? 0 })}
                  />
                )}
                {catalog[slot].category === 'Profiles' || slot === 'reinforcement' ? (
                  <Numeric
                    label="Stock bar length"
                    value={current.stockLength ?? null}
                    min={1000}
                    max={12000}
                    step={10}
                    unit="mm"
                    update={(v) => edit({ stockLength: v ?? undefined })}
                  />
                ) : null}
                {custom && (
                  <>
                    <TextField
                      label="Custom cut formula"
                      placeholder="e.g. CUT - FRAME_TRIM"
                      maxLength={160}
                      value={current.cutFormula ?? ''}
                      onChange={(e) => edit({ cutFormula: e.target.value || undefined })}
                    />
                    <TextField
                      label="Custom quantity formula"
                      placeholder="e.g. (GW + GH) * 2 / 1000"
                      maxLength={160}
                      value={current.qtyFormula ?? ''}
                      onChange={(e) => edit({ qtyFormula: e.target.value || undefined })}
                    />
                  </>
                )}
              </div>
              <div className="shop-form border-t pt-4">
                {listChooser}
                <Numeric
                  label="Unit rate"
                  value={list.rates[current.id]}
                  unit={'₹/' + pricingUnit(current)}
                  update={(n) => rate(current.id, n)}
                />
              </div>
              {canChangeUnit(slot) && (
                <p className="shop-note">
                  Changing units clears this part’s rate in every price list. Enter a new rate for each list before
                  quoting.
                </p>
              )}
              <p className="shop-note">
                {canCustomize(slot)
                  ? 'New part copies the selection. Choose its type, series and rates before saving. Base parts are available to every compatible series.'
                  : 'This item applies across the catalog. Edit its settings here.'}
              </p>
            </div>
          </div>
        )}
        {tab === 'Brands & systems' && (
          <div className="catalog-scroll space-y-5">
            <div className="shop-heading">
              <h3>Manufacturers</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => update((n) => n.definitions.brands.push({ id: key(), name: 'New brand' }))}
              >
                <Plus />
                Add brand
              </Button>
            </div>
            <div className="shop-form">
              {brands.map((b, i) => (
                <TextField
                  key={b.id}
                  label={'Brand ' + (i + 1)}
                  maxLength={72}
                  value={b.name}
                  onChange={(e) =>
                    update((n) => {
                      n.definitions.brands[i].name = e.target.value
                    })
                  }
                />
              ))}
            </div>
            <div className="shop-heading border-t pt-4">
              <h3>Product systems</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  update((n) =>
                    n.definitions.series.push({
                      id: key(),
                      system: 'slider',
                      brandId: brands[brands.length - 1].id,
                      name: 'New series',
                    }),
                  )
                }
              >
                <Plus />
                Add system
              </Button>
            </div>
            {series.map((s, i) => (
              <div key={s.id} className="shop-form three">
                <TextField
                  label={'Series ' + (i + 1)}
                  maxLength={72}
                  value={s.name}
                  onChange={(e) =>
                    update((n) => {
                      n.definitions.series[i].name = e.target.value
                    })
                  }
                />
                <Pick
                  label="Brand"
                  value={s.brandId}
                  options={brands.map((b) => [b.id, b.name])}
                  onChange={(v) =>
                    update((n) => {
                      n.definitions.series[i].brandId = v
                    })
                  }
                />
                <Pick
                  label="Product"
                  value={s.system}
                  options={Object.entries(systemNames)}
                  onChange={(v) =>
                    update((n) => {
                      n.definitions.series[i].system = v as System
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}
        {tab === 'Price lists' && (
          <div className="catalog-scroll space-y-4">
            <div className="shop-heading">
              <h3>Master rates · INR</h3>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const id = key()
                  update((n) => n.lists.push({ ...list, id, name: list.name + ' copy', rates: { ...list.rates } }))
                  chooseList(id)
                }}
              >
                <Copy />
                Duplicate list
              </Button>
            </div>
            <div className="shop-form">
              {listChooser}
              <TextField
                label="Price list name"
                maxLength={72}
                value={list.name}
                onChange={(e) =>
                  update((n) => {
                    n.lists.find((l) => l.id === listId)!.name = e.target.value
                  })
                }
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={m.defaultList === list.id}
              onClick={() =>
                update((n) => {
                  n.defaultList = list.id
                })
              }
            >
              {m.defaultList === list.id ? (
                <>
                  <Check />
                  Default for new quotes
                </>
              ) : (
                'Make default for new quotes'
              )}
            </Button>
            {tools}
            <p className="shop-note">
              Clear a rate to mark it missing. Enter zero for an intentional free component.
            </p>
            <div className="shop-form">
              {filtered.map((p) => (
                <Numeric
                  key={p.id}
                  label={p.name + ' · ' + p.code}
                  unit={'₹/' + pricingUnit(p)}
                  value={list.rates[p.id]}
                  update={(n) => rate(p.id, n)}
                />
              ))}
            </div>
          </div>
        )}
        {tab === 'Fabrication rules' && (
          <div className="catalog-scroll space-y-5">
            <h3>Sample workshop allowances</h3>
            <div className="shop-form">
              <Numeric
                label="Frame trim per cut"
                value={rules.frameTrim}
                min={0}
                max={30}
                step={1}
                unit="mm"
                update={(n) => rule({ frameTrim: n ?? 0 })}
              />
              <Numeric
                label="Sash overlap"
                value={rules.overlap}
                max={40}
                step={1}
                unit="mm"
                update={(n) => rule({ overlap: n ?? 0 })}
              />
              <Numeric
                label="Glass clearance per side"
                value={rules.glassGap}
                max={12}
                step={1}
                unit="mm"
                update={(n) => rule({ glassGap: n ?? 0 })}
              />
              <Numeric
                label="Rails per slider"
                value={rules.railCount ?? 0}
                max={4}
                step={1}
                unit="pc"
                update={(n) => rule({ railCount: n ?? 0 })}
              />
              <Numeric
                label="Steel trim per cut"
                value={rules.steelTrim}
                unit="mm"
                step={1}
                max={30}
                update={(n) => rule({ steelTrim: n ?? 0 })}
              />
              <Numeric
                label="Sealant coverage per cartridge"
                value={rules.sealantCoverage || null}
                unit="m"
                min={0.1}
                max={100}
                update={(n) => rule({ sealantCoverage: n ?? 0 })}
              />
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={rules.shared} onChange={(e) => rule({ shared: e.target.checked })} />
              Use shared dividers between openings
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={rules.reinforceFrame}
                onChange={(e) => rule({ reinforceFrame: e.target.checked })}
              />
              Reinforce external frame rails
            </label>
            <div className="border-t pt-4">
              <h3 className="mb-3">Linear stock cutting optimization defaults</h3>
              <div className="shop-form">
                <Numeric
                  label="Default stock bar length"
                  value={rules.stockLength ?? 6000}
                  min={1000}
                  max={12000}
                  step={50}
                  unit="mm"
                  update={(n) => rule({ stockLength: n ?? undefined })}
                />
                <Numeric
                  label="Saw kerf per cut"
                  value={rules.kerf ?? 4}
                  min={0}
                  max={20}
                  step={1}
                  unit="mm"
                  update={(n) => rule({ kerf: n ?? undefined })}
                />
                <Numeric
                  label="Bar end trim"
                  value={rules.barTrim ?? 20}
                  min={0}
                  max={200}
                  step={1}
                  unit="mm"
                  update={(n) => rule({ barTrim: n ?? undefined })}
                />
                <Numeric
                  label="Min reusable offcut"
                  value={rules.minOffcut ?? 400}
                  min={50}
                  max={2000}
                  step={10}
                  unit="mm"
                  update={(n) => rule({ minOffcut: n ?? undefined })}
                />
              </div>
            </div>
            <div className="border-t pt-4">
              <h3 className="mb-1">Manufacturing formulas</h3>
              <p className="shop-note mb-3">
                Override cut lengths or quantities with variables: W, H, SW, SH, GW, GH, P, Q, CUT, FRAME_TRIM,
                STEEL_TRIM, EXPOSED_M, SEALANT_COVERAGE and functions min, max, ceil, floor, round. Leave blank for
                built-in rules.
              </p>
              <div className="shop-form">
                {(Object.keys(defaultFormulaHints) as (keyof NonNullable<Formulas>)[]).map((key) => {
                  const meta = defaultFormulaHints[key]
                  const expr = rules.formulas?.[key] ?? ''
                  const err = expr.trim() ? validateFormula(expr) : null
                  let preview = ''
                  if (expr.trim() && !err) {
                    try {
                      preview =
                        String(
                          evaluateFormula(expr, {
                            W: 1800,
                            H: 1200,
                            INSIDE_W: 1716,
                            INSIDE_H: 1116,
                            SW: 858,
                            SH: 1116,
                            GW: 778,
                            GH: 1036,
                            P: 2,
                            Q: 1,
                            FRAME_W: 42,
                            SASH_W: 40,
                            OVERLAP: rules.overlap,
                            GLASS_GAP: rules.glassGap,
                            FRAME_TRIM: rules.frameTrim,
                            STEEL_TRIM: rules.steelTrim,
                            CUT: 1800,
                            EXPOSED_M: 6,
                            SEALANT_COVERAGE: rules.sealantCoverage,
                          }),
                        ) +
                        ' ' +
                        meta.unit
                    } catch {
                      preview = ''
                    }
                  }
                  return (
                    <div key={key} className="space-y-1">
                      <TextField
                        label={meta.label}
                        placeholder={meta.placeholder}
                        value={expr}
                        aria-invalid={!!err}
                        onChange={(e) => {
                          const val = e.target.value
                          const nextFormulas = { ...rules.formulas, [key]: val || undefined }
                          if (!val) delete nextFormulas[key]
                          rule({ formulas: Object.keys(nextFormulas).length ? nextFormulas : undefined })
                        }}
                      />
                      {err ? (
                        <small className="text-destructive">{err}</small>
                      ) : preview ? (
                        <small>Sample (1800×1200): {preview}</small>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>
            <p className="shop-note">
              Frame trim shortens the cut without changing the outer size. Overlap adds material at each meeting
              edge. Glass clearance reduces each pane on all sides. The sample frame price includes sliding rails
              at zero additional charge. Change the rail rate to price them separately. Shared dividers replace
              adjacent inner frame rails. Each side uses half the divider width. Cuts follow divider centre lines.
              Sash inserts use the selected reinforcement and trim. Change widths, weights and hardware counts in
              Components.
            </p>
          </div>
        )}
        {tab === 'Import & bulk edit' && (
          <CatalogOpsPanel
            master={m}
            listId={listId}
            onListChange={chooseList}
            onReplaceMaster={(next) => {
              set(next)
              if (!next.definitions.parts.some((p) => p.id === selected)) select('frame')
              if (!next.lists.some((l) => l.id === listId)) chooseList(next.defaultList)
            }}
            onError={error}
          />
        )}
      </div>
      {message && (
        <p role="alert" className="text-destructive">
          {message}
        </p>
      )}
      <div className="shop-footer">
        <span>
          {parts.length} parts · {series.length} systems · {list.name}
        </span>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button variant="outline" onClick={() => save(false)}>
          Save catalog
        </Button>
        <Button onClick={() => save(true)}>Save &amp; apply to quote</Button>
      </div>
    </>
  )
}
