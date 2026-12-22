import { useMemo } from 'react'
import { describePart, designLabel, finishNames, formatCurrency, groupMaterials, optimizeCutting, type CuttingOptions } from '@shared'
import { useWorkspace } from '@/store'
import { CostSummary } from '../pricing/Costing'
import { amountLabel, dims, glassList, mm, purchasing, type Scope } from './scope'

export function Analysis({ scope }: { scope: Scope }) {
  const { quote, amounts, fees, prices, blocks } = scope
  const currency = useWorkspace((s) => s.business.currency)
  return (
    <>
      <p className="mb-4 text-slate-600">
        {quote.book?.listName ?? 'Legacy rates'} · {currency} ·{' '}
        {scope.partial
          ? 'Allocated share of the full quote, including job charges.'
          : 'Costs and selling prices for the full quote.'}
      </p>
      <CostSummary quote={quote} amounts={amounts} fees={fees} currency={currency} />
      <h2>Design costs</h2>
      <table className="work-table" aria-label="Design costs">
        <thead>
          <tr>
            <th>Design</th>
            <th>Qty</th>
            <th>Base cost</th>
            <th>Unit price</th>
            <th>Before discount</th>
          </tr>
        </thead>
        <tbody>
          {blocks.map(({ item, total }, i) => (
            <tr key={item.id}>
              <td>
                {item.code} · {item.location || designLabel(item)}
              </td>
              <td>{item.quantity}</td>
              <td>{formatCurrency(total, currency)}</td>
              <td>{formatCurrency(prices[i].unit, currency)}</td>
              <td>{formatCurrency(prices[i].amount, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Cost by material group</h2>
      <table className="work-table" aria-label="Cost by material group">
        <thead>
          <tr>
            <th>Group</th>
            <th>Lines</th>
            <th>Status</th>
            <th>Base cost</th>
          </tr>
        </thead>
        <tbody>
          {groupMaterials(
            blocks.flatMap((b) => b.lines),
            quote.book,
          ).map((g) => (
            <tr key={g.category}>
              <td>{g.category}</td>
              <td>{g.entries.length}</td>
              <td>{g.incomplete ? 'Partial' : 'Priced'}</td>
              <td>{formatCurrency(g.subtotal, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="work-total">Base cost · {formatCurrency(amounts.subtotal, currency)}</p>
    </>
  )
}

export function PurchaseList({ scope }: { scope: Scope }) {
  const { quote, amounts } = scope
  const currency = useWorkspace((s) => s.business.currency)
  const lines = purchasing(quote)
  return (
    <>
      <p className="mb-4 text-slate-600">
        {lines.length} distinct parts · Net requirements before wastage and stock rounding. Excludes finish and
        assembly charges.
      </p>
      <table className="work-table" aria-label="Net purchase quantities">
        <thead>
          <tr>
            <th>Part / designs</th>
            <th>Pieces</th>
            <th>kg</th>
            <th>Required</th>
            <th>Rate</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.rateId}>
              <td>
                <b>{line.part.code}</b> · {line.part.name}
                <small>
                  {line.part.category} · {line.source}
                </small>
              </td>
              <td>{line.pieces ?? '—'}</td>
              <td>{line.weight ?? '—'}</td>
              <td>
                {line.quantity} {line.part.unit}
              </td>
              <td>{amountLabel(quote.rates[line.rateId], currency)}</td>
              <td>{amountLabel(line.amount, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="work-total">
        {amounts.missing.length ? 'Partial materials' : 'Materials'} · {formatCurrency(amounts.materials, currency)}
      </p>
    </>
  )
}
export function Production({ scope }: { scope: Scope }) {
  const { quote, blocks } = scope
  const rules = quote.book?.definitions.rules
  return (
    <>
      <p className="text-slate-600">
        Sample cutting plan · Confirm before fabrication. Lengths are per cut. Counts, weights and quantities
        include all units.
      </p>
      {rules ? (
        <p>
          Frame trim {rules.frameTrim} mm · Steel trim {rules.steelTrim} mm · Overlap {rules.overlap} mm · Glass
          clearance {rules.glassGap} mm per side
        </p>
      ) : (
        <p className="mt-2 bg-amber-50 p-3">
          Legacy estimate · Apply a current catalog to calculate individual profile and steel cuts.
        </p>
      )}
      {blocks.map(({ item, lines }) => (
        <section className="cut-page" key={item.id}>
          <h2>
            {item.code} · {item.location || item.name || designLabel(item)} · Qty {item.quantity}
          </h2>
          <p>
            {dims(item.width, item.height)} · {designLabel(item)} · {finishNames[item.finish]}{' '}
            {item.floor && ' · Floor ' + item.floor}
          </p>
          {item.notes && <p className="whitespace-pre-wrap text-slate-600">{item.notes}</p>}
          <h3>Glass cuts</h3>
          <table className="work-table" aria-label={item.code + ' glass cuts'}>
            <thead>
              <tr>
                <th>Glass</th>
                <th>Opening / panel</th>
                <th>Cut size</th>
                <th>Panes</th>
              </tr>
            </thead>
            <tbody>
              {glassList(item, quote).map((glass) => (
                <tr key={glass.ref}>
                  <td>{glass.name}</td>
                  <td>{glass.ref}</td>
                  <td>{glass.size}</td>
                  <td>{glass.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {groupMaterials(lines, quote.book)
            .filter((g) => g.category !== 'Glass')
            .map((g) => (
              <div key={g.category}>
                <h3>{g.category === 'Fabrication' ? 'Assembly & finish' : g.category}</h3>
                <table className="work-table" aria-label={item.code + ' ' + g.category}>
                  <thead>
                    <tr>
                      <th>
                        Part
                        <small>
                          {quote.number} · {item.code}
                        </small>
                      </th>
                      <th>Position</th>
                      <th>Cut / detail per unit</th>
                      <th>Pieces</th>
                      <th>kg</th>
                      <th>Required</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.entries.map((line, i) => {
                      const part = describePart(quote.book, line.rateId)
                      return (
                        <tr key={i}>
                          <td>
                            <b>{part.code}</b> · {part.name}
                          </td>
                          <td>{line.source}</td>
                          <td>{line.length !== undefined ? mm(line.length) + ' mm' : line.detail}</td>
                          <td>{line.pieces ?? '—'}</td>
                          <td>{line.weight ?? '—'}</td>
                          <td>
                            {line.quantity} {part.unit}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
        </section>
      ))}
    </>
  )
}

const barColors = ['#1d4ed8', '#0284c7', '#0f766e', '#4338ca', '#0369a1', '#2563eb']

export function CuttingPlanView({
  scope,
  options,
  onOptionsChange,
}: {
  scope: Scope
  options: CuttingOptions
  onOptionsChange: (next: CuttingOptions) => void
}) {
  const { quote } = scope
  const rules = quote.book?.definitions.rules
  const stockLength = options.defaultStockLength ?? rules?.stockLength ?? 6000
  const kerf = options.kerf ?? rules?.kerf ?? 4
  const barTrim = options.barTrim ?? rules?.barTrim ?? 20
  const minReusableOffcut = options.minReusableOffcut ?? rules?.minOffcut ?? 400

  const plan = useMemo(
    () =>
      optimizeCutting(quote, {
        defaultStockLength: stockLength,
        kerf,
        barTrim,
        minReusableOffcut,
      }),
    [quote, stockLength, kerf, barTrim, minReusableOffcut],
  )

  return (
    <>
      <p className="text-slate-600">
        1D linear stock nesting (First-Fit / Best-Fit Decreasing). Bars are grouped by profile and finish without
        prices.
      </p>
      <div className="my-3 grid grid-cols-2 gap-3 rounded-lg border bg-slate-50 p-3 text-xs sm:grid-cols-4 print:hidden">
        <label className="grid gap-1 font-medium">
          Stock bar (mm)
          <input
            type="number"
            aria-label="Stock bar length (mm)"
            min={1000}
            max={12000}
            step={50}
            className="rounded border bg-white px-2 py-1"
            value={stockLength}
            onChange={(e) =>
              onOptionsChange({ ...options, defaultStockLength: Math.max(1000, Number(e.target.value) || 6000) })
            }
          />
        </label>
        <label className="grid gap-1 font-medium">
          Saw kerf (mm)
          <input
            type="number"
            aria-label="Saw kerf (mm)"
            min={0}
            max={20}
            className="rounded border bg-white px-2 py-1"
            value={kerf}
            onChange={(e) => onOptionsChange({ ...options, kerf: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
        <label className="grid gap-1 font-medium">
          End trim (mm)
          <input
            type="number"
            aria-label="Bar end trim (mm)"
            min={0}
            max={200}
            className="rounded border bg-white px-2 py-1"
            value={barTrim}
            onChange={(e) => onOptionsChange({ ...options, barTrim: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
        <label className="grid gap-1 font-medium">
          Reusable offcut (mm)
          <input
            type="number"
            aria-label="Min reusable offcut (mm)"
            min={50}
            max={2000}
            step={10}
            className="rounded border bg-white px-2 py-1"
            value={minReusableOffcut}
            onChange={(e) =>
              onOptionsChange({ ...options, minReusableOffcut: Math.max(50, Number(e.target.value) || 400) })
            }
          />
        </label>
      </div>

      <div className="my-4 grid grid-cols-2 gap-3 rounded-lg border p-3 text-xs sm:grid-cols-4">
        <div>
          <span className="text-slate-500">Total stock bars</span>
          <strong className="block text-base">{plan.summary.totalBars}</strong>
        </div>
        <div>
          <span className="text-slate-500">Total linear cuts</span>
          <strong className="block text-base">
            {plan.summary.totalCuts} ({(plan.summary.totalNetMm / 1000).toFixed(2)} m)
          </strong>
        </div>
        <div>
          <span className="text-slate-500">Material yield</span>
          <strong className="block text-base text-primary">{plan.summary.utilizationPct}%</strong>
        </div>
        <div>
          <span className="text-slate-500">Reusable offcuts</span>
          <strong className="block text-base">{(plan.summary.reusableOffcutMm / 1000).toFixed(2)} m</strong>
        </div>
      </div>

      {plan.summary.oversizedCount > 0 && (
        <p role="alert" className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-xs text-red-900">
          {plan.summary.oversizedCount} cut(s) exceed the usable stock bar length ({stockLength - barTrim} mm).
          Increase stock bar length or split the design.
        </p>
      )}

      {plan.groups.map((group) => (
        <section key={group.key} className="cut-page">
          <h2>
            {group.code} · {group.name} ·{' '}
            {group.finish === 'mill' ? 'Mill / Uncoated' : finishNames[group.finish]}
          </h2>
          <p className="mb-2 text-xs text-slate-600">
            {group.barsNeeded} × {group.stockLength} mm bars · {group.totalCuts} cuts · Yield{' '}
            <b>{group.utilizationPct}%</b> · Reusable offcuts {(group.reusableOffcutMm / 1000).toFixed(2)} m ·
            Scrap {(group.scrapMm / 1000).toFixed(2)} m
          </p>
          {group.oversizedCuts.length > 0 && (
            <p className="mb-2 text-xs font-medium text-red-700">
              Oversized cuts: {group.oversizedCuts.map((c) => `${c.source} (${c.length} mm)`).join(', ')}
            </p>
          )}
          <div className="space-y-2">
            {group.bars.map((bar) => {
              let cursor = 0
              return (
                <div key={bar.barNumber} className="break-inside-avoid rounded border p-2 text-xs">
                  <div className="mb-1 flex flex-wrap justify-between gap-2">
                    <span>
                      <b>Bar #{bar.barNumber}</b> ({bar.stockLength} mm)
                    </span>
                    <span className="tabular-nums text-slate-600">
                      Used {bar.usedMm} mm · Kerf {bar.kerfMm} mm ·{' '}
                      <span className={bar.reusable ? 'font-semibold text-emerald-700' : ''}>
                        {bar.reusable ? 'Reusable offcut' : 'Waste'} {bar.wasteMm} mm
                      </span>{' '}
                      ({bar.utilizationPct}%)
                    </span>
                  </div>
                  <svg
                    viewBox={`0 0 ${bar.stockLength} 28`}
                    className="h-6 w-full rounded bg-slate-200"
                    role="img"
                    aria-label={`${group.code} bar ${bar.barNumber} layout`}
                  >
                    {bar.cuts.map((cut, ci) => {
                      const x = cursor
                      cursor += cut.length + (ci < bar.cuts.length - 1 ? group.kerf : 0)
                      const fill = barColors[ci % barColors.length]
                      return (
                        <g key={ci}>
                          <rect x={x} y={1} width={cut.length} height={26} fill={fill} rx={2} />
                          {cut.length >= bar.stockLength * 0.08 && (
                            <text
                              x={x + cut.length / 2}
                              y={18}
                              textAnchor="middle"
                              fill="white"
                              fontSize={Math.min(13, Math.max(9, bar.stockLength / 320))}
                              fontWeight="600"
                            >
                              {cut.itemCode}:{cut.length}
                            </text>
                          )}
                        </g>
                      )
                    })}
                    {bar.reusable && cursor < bar.stockLength && (
                      <rect
                        x={cursor}
                        y={1}
                        width={bar.stockLength - cursor}
                        height={26}
                        fill="#10b981"
                        fillOpacity={0.35}
                      />
                    )}
                  </svg>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Cuts: {bar.cuts.map((c) => `${c.source} (${mm(c.length)} mm)`).join(' · ')}
                  </p>
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </>
  )
}
