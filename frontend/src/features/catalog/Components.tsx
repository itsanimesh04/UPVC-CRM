import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Heading } from '@/components/controls'
import { useWorkspace } from '@/store'
import {
  bindDesign,
  pricingUnit,
  insertFor,
  catalog,
  finishNames,
  formatCurrency,
  frameSlot,
  getOpenings,
  glassSlots,
  hardwareSlots,
  panelCountFor,
  priceItem,
  profileAt,
  profileSlots,
  seriesFor,
  seriesOptionsFor,
  sides,
  stockFor,
  supports,
  updateOpening,
  validateDesign,
  type Design,
  type Opening,
  type Profile,
  type RateId,
  type Side,
  type StockPart,
} from '@shared'
import { WindowDrawing, type Part } from '../designer/WindowDrawing'
import { PartIcon, Pick, Sections } from './UI'

const tabs = ['System', 'Frame', 'Sash', 'Glass', 'Hardware'] as const
type Section = (typeof tabs)[number]
type Props = { design: Design; opening: Opening; close(): void; initial?: Part }
const sideOptions = sides.map((s) => [s, s[0].toUpperCase() + s.slice(1)] as [string, string])
const sectionFor = { glass: 'Glass', handle: 'Hardware', frame: 'Frame', track: 'System', sash: 'Sash' } as const

export function Components({ design, opening, close, initial }: Props) {
  const { draft, editItem, business } = useWorkspace()
  const currency = business.currency
  const book = draft.book!
  const { parts, brands } = book.definitions
  const [value, set] = useState(opening.design)
  const [tab, show] = useState<Section>(initial ? sectionFor[initial.kind] : 'System')
  const [side, edge] = useState<Side>(initial?.side ?? sides.find((s) => !value.inner?.includes(s)) ?? 'top')
  const [index, panel] = useState(
    panelCountFor(value) > 1 ? (initial?.index ?? (initial?.panel === 'right' ? panelCountFor(value) - 1 : 0)) : 0,
  )
  const [steelScope, setSteelScope] = useState('opening')
  const [scope, range] = useState('edge')
  const [handleFinish, color] = useState(value.handleFinish)
  const count = panelCountFor(value)
  const ordinal = getOpenings(design).findIndex((o) => o.id === opening.id) + 1
  const current = seriesFor(book, value.system, value.seriesId)
  const available = seriesOptionsFor(book, value.system)
  const next = bindDesign(updateOpening(design, opening.id, { ...value, handleFinish }), book)
  const active = getOpenings(next).find((o) => o.id === opening.id)!.design
  const error = validateDesign(next)
  const price = error ? null : priceItem(next, draft.rates, book)
  const shared = active.inner ?? []
  const isFrame = tab === 'Frame'
  const fixed = value.system === 'fixed'
  const choices = (slots: readonly RateId[]) =>
    parts.filter(
      (p) =>
        slots.includes(p.slot) && supports(p.slot, value.system) && (!p.seriesId || p.seriesId === current.id),
    )
  const key = isFrame ? 'frame-' + side : 'sash-' + index + '-' + side
  const slot = isFrame ? frameSlot[value.system] : profileAt(value, index)[side]
  const selected = stockFor(book, value, slot, key)
  const insert = insertFor(book, value, key, selected)
  function chooseInsert(part: StockPart) {
    const picks = { ...value.picks }
    if (steelScope === 'opening') {
      for (const name of Object.keys(picks)) if (name.startsWith('steel-')) delete picks[name]
      picks.reinforcement = part.id
    } else picks['steel-' + key] = part.id
    set({ ...value, picks })
  }
  function changeSeries(id: string) {
    const picks = Object.fromEntries(
      Object.entries(value.picks ?? {}).filter(([, part]) => {
        const p = parts.find((p) => p.id === part)
        return p && (!p.seriesId || p.seriesId === id)
      }),
    )
    set({ ...value, seriesId: id, picks })
  }
  function choosePart(key: string, p: StockPart) {
    const picks = { ...value.picks, [key]: p.id }
    if (key === 'glass') set({ ...value, picks, glass: p.slot as Design['glass'] })
    else if (key === 'handle') set({ ...value, picks, handle: p.slot as Design['handle'] })
    else set({ ...value, picks })
  }
  function applyRail(p: StockPart) {
    const picks = { ...value.picks }
    const rails = Array.from({ length: count }, (_, i) => ({ ...profileAt(value, i) }))
    for (const target of scope === 'edge' ? [side] : sides) {
      if (isFrame) {
        if (!shared.includes(target)) picks['frame-' + target] = p.id
      } else {
        for (let i = 0; i < count; i++) {
          if (scope !== 'all' && i !== index) continue
          rails[i][target] = p.slot as Profile
          picks['sash-' + i + '-' + target] = p.id
        }
      }
    }
    set(
      isFrame
        ? { ...value, picks }
        : {
            ...value,
            picks,
            profiles: { left: rails[0], right: count > 1 ? rails[count - 1] : value.profiles.right },
            middleProfiles: count > 2 ? rails.slice(1, -1) : undefined,
          },
    )
  }
  function select(p: Part) {
    show(sectionFor[p.kind])
    range('edge')
    if (p.side) edge(p.side)
    if (p.panel) panel(p.index ?? (p.panel === 'right' ? count - 1 : 0))
  }
  function cards(items: StockPart[], picked: StockPart, choose: (p: StockPart) => void) {
    return (
      <div className="grid gap-2">
        {items.map((p) => {
          const r = draft.rates[p.id]
          return (
            <button
              className="part-pick"
              aria-label={p.name + ' · ' + p.code}
              key={p.id}
              aria-pressed={p.id === picked.id}
              onClick={() => choose(p)}
            >
              <PartIcon part={p} />
              <span className="min-w-0 flex-1">
                <b>{p.name}</b>
                <small>
                  {p.code}
                  {p.kg > 0 && ' · ' + p.kg + ' kg/m'}
                  {(isFrame || tab === 'Sash') && p.slot !== 'reinforcement' && ' · ' + p.width + ' mm'}
                </small>
              </span>
              <span>{r === null ? 'Missing' : formatCurrency(r, currency) + ' / ' + pricingUnit(p)}</span>
            </button>
          )
        })}
      </div>
    )
  }
  const panelRef: Part['panel'] = index === count - 1 && count > 1 ? 'right' : 'left'
  const target: Part =
    tab === 'Frame'
      ? { kind: 'frame', side }
      : tab === 'System'
        ? { kind: 'track' }
        : {
            kind: tab === 'Sash' ? 'sash' : tab === 'Hardware' && !fixed ? 'handle' : 'glass',
            panel: panelRef,
            index: count > 2 ? index : undefined,
            side: tab === 'Sash' ? side : undefined,
          }
  const extraSlots: RateId[] = [
    'bead',
    'gasket',
    'interlock',
    'astragal',
    'runner',
    'roller',
    'rollerScrew',
    'pile',
    'stop',
    'drain',
    'anchor',
    'silicone',
    'hinge',
    'stay',
    'flushBolt',
    'screw',
    'mesh',
  ]
  return (
    <>
      <Heading title="Component properties">
        {design.code} · Opening A{ordinal} · {active.width} × {active.height} mm · {book.listName} · Sample rules
      </Heading>
      <Sections
        options={fixed ? tabs.filter((t) => t !== 'Sash') : tabs}
        value={tab}
        select={(t) => {
          show(t)
          range('edge')
        }}
      />
      <div className="components-panes">
        <div className="component-model">
          <strong>
            {brands.find((b) => b.id === current.brandId)?.name} · {current.name}
          </strong>
          <WindowDrawing
            design={error ? opening.design : active}
            selected={target}
            onSelect={select}
            showTrack={false}
            showDimensions={false}
          />
          <p className="shop-note">
            Select a part in the drawing to inspect it. Apply commits all changes as one edit.
          </p>
        </div>
        <div className="specs" key={tab}>
          {tab === 'System' && (
            <>
              <h3>Compatible systems</h3>
              <Pick
                label="Manufacturer"
                value={current.brandId}
                options={brands
                  .filter((b) => available.some((s) => s.brandId === b.id))
                  .map((b) => [b.id, b.name])}
                onChange={(id) => changeSeries(available.find((s) => s.brandId === id)!.id)}
              />
              <Pick
                label="System series"
                value={current.id}
                options={available.filter((s) => s.brandId === current.brandId).map((s) => [s.id, s.name])}
                onChange={changeSeries}
              />
              <p className="shop-note">
                The opening type determines available systems. Switching series keeps compatible components and
                restores the base part for incompatible selections.
              </p>
              <div className="shop-heading border-t pt-3">
                <h3>Outer frame</h3>
                <Button size="sm" variant="outline" onClick={() => show('Frame')}>
                  Configure sides
                </Button>
              </div>
              {sides.map((s) => (
                <div key={s} className="flex justify-between gap-2 text-[13px]">
                  <span className="capitalize">{s}</span>
                  <b>
                    {shared.includes(s)
                      ? 'Shared divider'
                      : stockFor(book, value, frameSlot[value.system], 'frame-' + s).name}
                  </b>
                </div>
              ))}
            </>
          )}
          {(isFrame || tab === 'Sash') && (
            <>
              <div className="shop-form">
                {!isFrame && (
                  <Pick
                    label="Panel"
                    value={String(index)}
                    options={Array.from({ length: count }, (_, i) => [String(i), 'Panel ' + (i + 1)])}
                    onChange={(v) => panel(Number(v))}
                  />
                )}
                <Pick label="Side" value={side} options={sideOptions} onChange={(v) => edge(v as Side)} />
                <Pick
                  label="Change scope"
                  value={scope}
                  onChange={range}
                  options={
                    isFrame
                      ? [
                          ['edge', 'This side'],
                          ['panel', 'All outer sides'],
                        ]
                      : [
                          ['edge', 'This side'],
                          ['panel', 'Whole panel'],
                          ['all', 'All panels'],
                        ]
                  }
                />
              </div>
              <h3>{isFrame ? 'Frame section' : 'Sash section'}</h3>
              {isFrame && shared.includes(side) && scope === 'edge' ? (
                <p className="shop-note">This edge uses the shared divider. Set its width and rate in Catalog.</p>
              ) : (
                cards(choices(isFrame ? [slot] : profileSlots), selected, applyRail)
              )}
              {(!isFrame || (book.definitions.rules.reinforceFrame && !shared.includes(side))) && (
                <>
                  <h3>Reinforcement</h3>
                  {selected.insertId ? (
                    <p className="shop-note">
                      {selected.name} requires {insert.name} · {insert.kg} kg/m. Set this pairing in Catalog.
                    </p>
                  ) : (
                    <>
                      <Pick
                        label="Insert scope"
                        value={steelScope}
                        options={[
                          ['opening', 'Entire opening'],
                          ['edge', 'This side only'],
                        ]}
                        onChange={setSteelScope}
                      />
                      {cards(choices(['reinforcement']), insert, chooseInsert)}
                      <p className="shop-note">
                        The highlighted insert is for this edge. Changing the entire opening replaces side
                        overrides. Required pairings take precedence.
                      </p>
                    </>
                  )}
                </>
              )}
            </>
          )}
          {tab === 'Glass' && (
            <>
              <h3>Glass for this opening</h3>
              {cards(choices(glassSlots), stockFor(book, value, value.glass, 'glass'), (p) =>
                choosePart('glass', p),
              )}
            </>
          )}
          {tab === 'Hardware' && (
            <>
              {!fixed && (
                <>
                  <h3>Handles · all panels</h3>
                  {cards(choices(hardwareSlots), stockFor(book, value, value.handle, 'handle'), (p) =>
                    choosePart('handle', p),
                  )}
                  <Pick
                    label="Handle finish"
                    value={handleFinish ?? ''}
                    options={[['', 'Brushed metal'], ...Object.entries(finishNames)]}
                    onChange={(v) => color(v ? (v as Design['finish']) : undefined)}
                  />
                </>
              )}
              <h3>Accessories</h3>
              {extraSlots
                .filter(
                  (s) =>
                    supports(s, value.system) &&
                    (s !== 'mesh' || value.mesh) &&
                    (s !== 'runner' || book.definitions.rules.railCount),
                )
                .map((s) => (
                  <Pick
                    key={s}
                    label={catalog[s].name}
                    value={stockFor(book, value, s).id}
                    options={choices([s]).map((p) => [p.id, p.code + ' · ' + p.name])}
                    onChange={(id) => choosePart(s, parts.find((p) => p.id === id)!)}
                  />
                ))}
            </>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="shop-footer">
        <span>
          {price && (
            <>
              {price.missing.length ? 'Partial item cost' : 'Item cost'} · <b>{formatCurrency(price.total, currency)}</b>
            </>
          )}
        </span>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          disabled={!!error}
          onClick={() => {
            editItem(next)
            close()
          }}
        >
          Apply components
        </Button>
      </div>
    </>
  )
}
