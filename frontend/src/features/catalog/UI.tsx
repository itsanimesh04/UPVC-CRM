import { useId, type ReactNode } from 'react'
import { Box, Layers, Settings2, Wrench } from 'lucide-react'
import { catalog, glassSlots, hardwareSlots, hasWidth, type StockPart } from '@shared'
import './catalog.css'

export function Pick({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: string
  options: [string, string][]
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="shop-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Sections<T extends string>({
  value,
  options,
  select,
}: {
  value: T
  options: readonly T[]
  select: (key: T) => void
}) {
  return (
    <div className="shop-tabs">
      {options.map((key) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => select(key)}>
          {key}
        </button>
      ))}
    </div>
  )
}

export function Numeric({
  label,
  value,
  update,
  unit,
  min = 0,
  max = 1000000,
  step = 0.01,
}: {
  label: string
  value: number | null
  update: (n: number | null) => void
  unit?: string
  min?: number
  max?: number
  step?: number
}) {
  const id = useId()
  return (
    <div className="shop-field">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          type="number"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          placeholder="Missing"
          value={value ?? ''}
          onChange={(e) => update(e.target.value === '' ? null : Number(e.target.value))}
        />
        {unit && <span className="input-suffix">{unit}</span>}
      </div>
    </div>
  )
}

export function PartIcon({ part, large = false }: { part: StockPart; large?: boolean }) {
  const { slot } = part
  let icon: ReactNode
  if (hasWidth(slot) || slot === 'reinforcement') {
    const width = Math.max(24, Math.min(52, part.width * 0.72 + 8))
    icon = (
      <svg viewBox="0 0 64 64" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden>
        <g transform={'translate(' + (64 - width) / 2 + ' 0)'}>
          <rect x="0" y="15" width={width} height="34" rx="1" fill="white" />
          {slot === 'reinforcement' ? (
            <rect x="4" y="19" width={width - 8} height="26" />
          ) : (
            <>
              <path d={'M0 23H' + width + ' M0 41H' + width + ' M8 15V49 M' + (width - 8) + ' 15V49'} />
              <path d={'M0 15V8H5 M' + width + ' 15V8h-5 M0 49v6h6 M' + width + ' 49v6h-6'} />
              {slot === 'frame' && <path d={'M' + width / 2 + ' 23v-15h4'} />}
            </>
          )}
        </g>
      </svg>
    )
  } else if (hardwareSlots.includes(slot)) {
    icon = (
      <svg viewBox="0 0 64 64" stroke="currentColor" strokeWidth="2.5" fill="white" aria-hidden>
        <rect x={slot === 'lever' ? 12 : 24} y="6" width="16" height="52" rx="7" />
        {slot === 'lever' ? (
          <path d="M20 25h30q7 0 4 7H20a4 4 0 0 1 0-7Z" />
        ) : slot === 'latch' ? (
          <rect x="28" y="15" width="8" height="14" rx="2" fill="currentColor" />
        ) : (
          <rect x="29" y="16" width="6" height="32" rx="3" />
        )}
      </svg>
    )
  } else if (glassSlots.includes(slot)) icon = <Layers />
  else if (catalog[slot].category === 'Hardware') icon = <Wrench />
  else icon = slot === 'assembly' ? <Settings2 /> : <Box />
  return (
    <span aria-hidden className={'part-art' + (large ? ' large' : '')}>
      {icon}
    </span>
  )
}
