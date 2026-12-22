import { useId, useLayoutEffect, useRef, useState, type SVGProps } from 'react'
import {
  designLabel,
  frameInside,
  hingeCount,
  isDoorSystem,
  isHingedSideSystem,
  isSliderSystem,
  measureLayout,
  panelBoxes,
  sides,
  type Design,
  type Divider,
  type Handle,
  type Panel,
  type PanelBox,
  type Rect as Box,
  type Side,
  type System,
} from '@shared'
import './drawing.css'

export type Part = {
  kind: 'frame' | 'glass' | 'handle' | 'sash' | 'track'
  panel?: Panel
  side?: Side
  openingId?: string
  index?: number
}

type DrawingProps = {
  design: Design
  mode?: 'editor' | 'thumbnail' | 'print'
  selected?: Part | null
  onSelect?: (part: Part) => void
  activeOpening?: string
  onOpening?: (id: string) => void
  onDivider?: (id: string) => void
  chooseOpening?: boolean
  onDimension?: (axis: 'width' | 'height', rect: DOMRect) => void
  showDimensions?: boolean
  showTrack?: boolean
}

type Target = (part: Part) => SVGProps<SVGGElement>

export function partId(part: Part) {
  return [part.openingId, part.kind, part.panel, part.side, part.index]
    .filter((value) => value !== undefined)
    .join('-')
}

export function partLabel(system: System, part: Part) {
  if (part.kind === 'frame') return 'Outer frame' + (part.side ? ' ' + part.side : '')
  if (part.kind === 'track') {
    if (part.side) {
      if (part.side === 'top') return 'Top friction stays'
      if (system === 'casement') return part.side === 'left' ? 'Left stays' : 'Right stays'
      return part.side === 'left' ? 'Left door hinges' : 'Right door hinges'
    }
    if (system === 'slider3') return 'Three-track layout'
    if (system === 'casement') return 'Casement swing plan'
    if (system === 'awning') return 'Top-hung swing plan'
    if (system === 'doubleDoor') return 'Double door swing plan'
    return system === 'door' ? 'Door swing plan' : 'Two-track layout'
  }
  const side = part.index !== undefined ? `Panel ${part.index + 1}` : part.panel === 'right' ? 'Right' : 'Left'
  const panel =
    isSliderSystem(system) || system === 'doubleDoor'
      ? side
      : system === 'door'
        ? 'Door'
        : system === 'casement'
          ? 'Casement'
          : system === 'awning'
            ? 'Awning'
            : 'Fixed'
  return [panel, part.kind, part.side].filter(Boolean).join(' ')
}

export const finishes = {
  graphite: ['#151b23', '#333a45', '#525c68', '#a8b4c0'],
  bronze: ['#37211b', '#674638', '#926e59', '#d7b398'],
  silver: ['#616975', '#abb2bc', '#d4d9df', '#fbfcff'],
  white: ['#929ba9', '#dae0e5', '#f7f9fb', '#ffffff'],
}

export const panes = {
  clear: ['#c7e7fd', '#bee2fc', '#b5dffc'],
  tinted: ['#7596a9', '#66899c', '#507992'],
  frosted: ['#eff4fa', '#e6ecf2', '#dae1e8'],
}

function Materials({ id, design, scale }: { id: string; design: Design; scale: number }) {
  const [edge, shadow, face, highlight] = finishes[design.finish]
  const [sky, middle, lower] = panes[design.glass]
  return (
    <defs>
      {(['frame', 'sash'] as const).map((kind) => (
        <linearGradient key={kind} id={id + kind} x2=".5" y2="1">
          <stop stopColor={kind === 'frame' ? face : edge} />
          <stop offset=".2" stopColor={kind === 'frame' ? face : shadow} />
          <stop offset=".65" stopColor={kind === 'frame' ? shadow : face} />
          <stop offset="1" stopColor={shadow} />
        </linearGradient>
      ))}
      <linearGradient id={id + 'metal'}>
        <stop stopColor="#838b94" />
        <stop offset=".25" stopColor="white" />
        <stop offset=".85" stopColor="#adb1b8" />
        <stop offset="1" stopColor="#f0f3f8" />
      </linearGradient>
      <linearGradient id={id + 'pane'} x2=".3" y2="1">
        <stop stopColor={sky} />
        <stop offset=".5" stopColor={middle} />
        <stop offset="1" stopColor={lower} />
      </linearGradient>
      <linearGradient id={id + 'light'} x2=".12" y2="1">
        <stop stopColor="white" stopOpacity=".62" />
        <stop offset="1" stopColor="white" stopOpacity=".04" />
      </linearGradient>
      {(['x', 'y'] as const).map((axis) => (
        <linearGradient key={axis} id={id + axis} x2={axis === 'x' ? 1 : 0} y2={axis === 'y' ? 1 : 0}>
          <stop stopColor="#255074" stopOpacity=".18" />
          <stop offset=".055" stopColor="#255074" stopOpacity="0" />
          <stop offset=".945" stopColor="#255074" stopOpacity="0" />
          <stop offset="1" stopColor="#255074" stopOpacity=".12" />
        </linearGradient>
      ))}
      <linearGradient id={id + 'bevel'} x2="0" y2="1">
        <stop stopColor={highlight} />
        <stop offset=".45" stopColor={face} />
        <stop offset="1" stopColor={highlight} />
      </linearGradient>
      <pattern id={id + 'hatch'} width="10" height="10" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#ebedf1" />
        <path d="M0 10L10 0" stroke="#9aa5b3" strokeWidth=".8" />
      </pattern>
      {design.mesh && (
        <pattern
          id={id + 'mesh'}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform={`scale(${1 / scale}) rotate(45)`}
        >
          <rect width="6" height="6" fill="#324861" fillOpacity=".06" />
          <path d="M0 6V0H6" stroke="#224563" strokeOpacity=".48" strokeWidth="1.2" fill="none" />
        </pattern>
      )}
    </defs>
  )
}

// Each mitre connects corresponding corners, even when adjacent profiles differ.
function edges({ x, y, width, height }: Box) {
  const right = x + width
  const bottom = y + height
  return {
    top: [
      [x, y],
      [right, y],
    ],
    right: [
      [right, y],
      [right, bottom],
    ],
    bottom: [
      [right, bottom],
      [x, bottom],
    ],
    left: [
      [x, bottom],
      [x, y],
    ],
  }
}

function Rail({
  id,
  outside,
  inside,
  panel,
  target,
  color,
}: {
  id: string
  outside: Box
  inside: Box
  panel?: Panel
  target: Target
  color: string
}) {
  const outer = edges(outside)
  const inner = edges(inside)
  const kind = panel ? 'sash' : 'frame'
  return (
    <g>
      {sides.map((side) => {
        const points = [...outer[side], inner[side][1], inner[side][0]].join(' ')
        const button = panel ? target({ kind: 'sash', panel, side }) : target({ kind: 'frame', side })
        return (
          <g key={side} {...button}>
            <polygon points={points} fill={`url(#${id}${kind})`} stroke={color} strokeWidth="3" />
            <polygon points={points} className="drawing-highlight" />
          </g>
        )
      })}
      {[outside, inside].map(({ x, y, width, height }, i) => {
        const inset = i === 0 ? 4 : -4
        return (
          <rect
            key={i}
            x={x + inset}
            y={y + inset}
            width={width - 2 * inset}
            height={height - 2 * inset}
            fill="none"
            stroke={`url(#${id}bevel)`}
            strokeWidth="2"
            pointerEvents="none"
          />
        )
      })}
    </g>
  )
}

function Arrow({ x, y, length, direction }: { x: number; y: number; length: number; direction: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${((direction < 0 ? -1 : 1) * length) / 48} ${length / 48})`}
      d={`M-24 0H24 M18 -6L24 0L18 6${direction === 0 ? ' M-18 -6L-24 0L-18 6' : ''}`}
      fill="none"
      stroke="#0b47d4"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      pointerEvents="none"
    />
  )
}

function Pane({
  id,
  box,
  panel,
  arrow,
  direction,
  target,
  frosted,
  mesh,
}: {
  id: string
  box: Box
  panel: Panel
  arrow: number
  direction: number
  target: Target
  frosted: boolean
  mesh: boolean
}) {
  const right = panel === 'right'
  return (
    <g {...target({ kind: 'glass', panel })}>
      <rect {...box} fill={`url(#${id}pane)`} />
      <svg
        {...box}
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        overflow="hidden"
        pointerEvents="none"
      >
        <g fill={`url(#${id}light)`} opacity={frosted ? 0.15 : 0.92}>
          <path d={right ? 'M69 0H89L0 100H-20Z' : 'M71 0H99L10 100H-18Z'} />
          <path
            d={right ? 'M46 0H54L-35 100H-43Z M95 0H101L12 100H6Z' : 'M54 0H60L-29 100H-35Z'}
            opacity=".6"
          />
          <path d="M58 100L100 53V63L67 100Z" transform="rotate(180 50 50)" opacity=".24" />
        </g>
        <path d="M58 100L100 53V63L67 100Z" fill="white" opacity={frosted ? 0.06 : 0.3} />
      </svg>
      <rect {...box} fill={`url(#${id}x)`} />
      <rect {...box} fill={`url(#${id}y)`} stroke="#2b3d50" strokeWidth="2" />
      {mesh && <rect {...box} fill={`url(#${id}mesh)`} data-mesh="true" />}
      {arrow > 0 && (
        <Arrow
          x={box.x + box.width / 2}
          y={box.y + box.height / 2}
          length={Math.min(arrow, box.width * 0.48, box.height * 0.8)}
          direction={direction}
        />
      )}
      <rect {...box} className="drawing-highlight" />
    </g>
  )
}

function Grip({
  id,
  box,
  panel,
  handle,
  target,
  scale,
  hinge,
  finish,
  horizontal = false,
}: {
  finish?: Design['finish']
  id: string
  box: Box
  panel: Panel
  handle: Handle
  target: Target
  scale: number
  hinge?: Panel
  horizontal?: boolean
}) {
  const right = hinge ? hinge === 'left' : panel === 'right'
  const metal = finish ? finishes[finish][2] : `url(#${id}metal)`
  const span = horizontal ? box.height : box.width
  const width = Math.min(29, span * 0.76)
  const hit = Math.min(Math.max(width, 20 / scale), span * 1.55)
  const rotation = horizontal ? ' rotate(90)' : ''
  return (
    <g
      transform={`translate(${box.x + box.width / 2} ${box.y + box.height / 2})${rotation}`}
      {...target({ kind: 'handle', panel })}
    >
      <g transform={`scale(${right ? -1 : 1} 1)`} fill={metal} stroke="#151922" strokeWidth="3">
        <rect x={-width / 2} y="-79" width={width} height="158" rx={width / 2} />
        {handle === 'pull' && (
          <rect x="-6" y="-51" width="12" height="102" rx="6" fill="#14181e" stroke="#777e89" />
        )}
        {handle === 'latch' && (
          <>
            <rect x="-8" y="-59" width="16" height="118" rx="5" fill="#323d4c" />
            <rect x="-9" y="-44" width="18" height="36" rx="4" />
            <circle cx="0" cy="35" r="4" fill="#6ee7b7" stroke="none" />
          </>
        )}
        {handle === 'lever' && (
          <g transform={hinge ? 'translate(0 40)' : undefined}>
            <circle cx="0" cy="-40" r="16" />
            <path
              d={
                hinge
                  ? 'M0 -50H114Q124 -50 124 -40T114 -30H0Q-10 -30 -10 -40T0 -50Z'
                  : 'M-3 -50H26Q44 -50 44 -32V59Q44 69 35 69T26 60V-30H-3Q-12 -30 -12 -40T-3 -50Z'
              }
            />
          </g>
        )}
      </g>
      <rect x={-hit / 2} y="-84" width={hit} height="168" rx="12" className="drawing-highlight" />
    </g>
  )
}

// TODO: confirm hinge spacing, opening notation and hardware rules. Demo elevation only.
function DoorHinges({
  count,
  id,
  sash,
  glass,
  hinge,
  target,
  thumbnail,
  showHardware = true,
}: {
  count: number
  id: string
  sash: Box
  glass: Box
  hinge: Panel
  target: Target
  thumbnail: boolean
  showHardware?: boolean
}) {
  const right = hinge === 'right'
  const axis = right ? sash.x + sash.width : sash.x
  const start = right ? glass.x + glass.width : glass.x
  const end = right ? glass.x : glass.x + glass.width
  const barrel = Math.min(100, sash.height / (count * 2))
  return (
    <>
      <path
        d={`M${start} ${glass.y} L${end} ${glass.y + glass.height / 2} L${start} ${glass.y + glass.height}`}
        fill="none"
        stroke="#214d8b"
        strokeWidth={thumbnail ? 0.85 : 1.35}
        strokeOpacity=".78"
        strokeDasharray={thumbnail ? '2 1.5' : '6 4'}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      {showHardware && (
        <g {...target({ kind: 'track', side: hinge })}>
          {Array.from({ length: count }, (_, i) => {
            const middle = sash.y + (sash.height * (i + 0.5)) / count
            return (
              <g key={i} transform={`translate(${axis} ${middle - barrel / 2})`}>
                <rect
                  x="-13"
                  width="26"
                  height={barrel}
                  rx="5"
                  fill={`url(#${id}metal)`}
                  stroke="#151922"
                  strokeWidth="3"
                />
                <path d={`M-13 ${barrel / 3}h26 M-13 ${(barrel * 2) / 3}h26`} stroke="#151922" strokeWidth="3" />
                <rect x="-22" y="-6" width="44" height={barrel + 12} rx="7" className="drawing-highlight" />
              </g>
            )
          })}
        </g>
      )}
    </>
  )
}

function AwningSwing({
  id,
  sash,
  glass,
  target,
  thumbnail,
}: {
  id: string
  sash: Box
  glass: Box
  target: Target
  thumbnail: boolean
}) {
  const stayWidth = Math.min(80, sash.width / 6)
  return (
    <>
      <path
        d={`M${glass.x} ${glass.y + glass.height} L${glass.x + glass.width / 2} ${glass.y} L${glass.x + glass.width} ${glass.y + glass.height}`}
        fill="none"
        stroke="#214d8b"
        strokeWidth={thumbnail ? 0.85 : 1.35}
        strokeOpacity=".78"
        strokeDasharray={thumbnail ? '2 1.5' : '6 4'}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      <g {...target({ kind: 'track', side: 'top' })}>
        {[0.25, 0.75].map((f, i) => (
          <g key={i} transform={`translate(${sash.x + sash.width * f - stayWidth / 2} ${sash.y})`}>
            <rect
              y="-11"
              width={stayWidth}
              height="22"
              rx="4"
              fill={`url(#${id}metal)`}
              stroke="#151922"
              strokeWidth="3"
            />
            <rect x="-6" y="-18" width={stayWidth + 12} height="36" rx="6" className="drawing-highlight" />
          </g>
        ))}
      </g>
    </>
  )
}

function interactive(id: string, label: string, run?: (node: SVGGElement) => void): SVGProps<SVGGElement> {
  if (!run) return {}
  return {
    id,
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: (event) => {
      event.stopPropagation()
      run(event.currentTarget)
    },
    onKeyDown: (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) run(event.currentTarget)
      }
    },
  }
}

function Dimension({
  id,
  axis,
  value,
  length,
  size,
  onEdit,
}: {
  id: string
  axis: 'width' | 'height'
  value: number
  length: number
  size: number
  onEdit?: DrawingProps['onDimension']
}) {
  const half = length / size / 2
  const edit =
    onEdit && ((node: SVGGElement) => onEdit(axis, (node.querySelector('text') ?? node).getBoundingClientRect()))
  return (
    <g
      transform={`scale(${size}) translate(0 -25)`}
      {...interactive(id + axis, `Edit ${axis}`, edit)}
      className="drawing-dimension"
    >
      <g fill="currentColor">
        <path
          d={`M${-half} 0H${half} M${-half} -10v20 M${half} -10v20`}
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path d={`M${-half} 0l7 -3v6Z M${half} 0l-7 -3v6Z`} />
      </g>
      <rect x="-49" y="-31" width="98" height="31" rx="4" fill="transparent" />
      <text y="-10" textAnchor="middle" fontSize="16" fontWeight="500" fill="currentColor">
        {value} mm
      </text>
    </g>
  )
}

// TODO: confirm the track sequence and sliding directions for larger systems.
export function panelDirection(index: number, count: number) {
  return Math.sign((count - 1) / 2 - index)
}

function Track({
  id,
  length,
  target,
  count,
  mesh,
  caption,
  tracks = 2,
}: {
  id: string
  length: number
  target: Target
  count: number
  mesh: boolean
  caption: string
  tracks?: 2 | 3
}) {
  const end = length / 2
  const rail = end - Math.min(end * 0.17, 40)
  const pitch = (rail * 2) / count
  const arrow = Math.min(41, pitch * 0.62)
  return (
    <g {...target({ kind: 'track' })}>
      <g textAnchor="middle" fontSize="14" fontWeight="500" fill="#132039">
        <text y="13">{caption}Outside</text>
        <text y="96">Inside</text>
      </g>
      {[1, -1].map((direction) => (
        <g
          key={direction}
          transform={direction === 1 ? undefined : 'rotate(180 0 54)'}
          stroke="#192331"
          strokeWidth="1.25"
          strokeLinejoin="round"
        >
          <path d={`M${-end} 28H${-rail - 8}V80H${-end}`} fill={`url(#${id}hatch)`} />
          <rect x={-rail - 8} y="39" width="8" height="31" fill="#f5f8fa" />
          <path d={`M${-rail - 2.8} 39V70`} strokeWidth=".9" />
        </g>
      ))}
      {mesh && <path d={`M${-rail} 32H${rail}`} stroke="#324861" strokeWidth="2" strokeDasharray="2 2" />}
      {Array.from({ length: count }, (_, index) => {
        const x = -rail + index * pitch
        const lane = tracks === 3 ? index % 3 : index % 2
        const y = tracks === 3 ? (lane === 0 ? 37 : lane === 1 ? 45 : 53) : lane === 0 ? 40 : 44
        const h = tracks === 3 ? 18 : 24
        const lip = Math.min(6, pitch * 0.15)
        const a = index === 0 ? x : x - lip
        const b = index === count - 1 ? x + pitch : x + pitch + lip
        const middle = y + h / 2
        return (
          <g key={index} fill="#def0ff" stroke="#192331" strokeLinejoin="round">
            <path strokeWidth="1.2" d={`M${a} ${y}H${b}v${h}H${a}Z`} />
            <path strokeWidth=".9" d={`M${a} ${y + 3}H${b} M${a} ${y + h - 3}H${b}`} />
            <Arrow x={x + pitch / 2} y={middle} length={arrow} direction={panelDirection(index, count)} />
          </g>
        )
      })}
      <rect x={-end - 4} y="23" width={length + 8} height="62" rx="4" className="drawing-highlight" />
    </g>
  )
}

function DoorPlan({
  id,
  hinge,
  target,
  caption,
  system,
}: {
  id: string
  hinge: Panel
  target: Target
  caption: string
  system: System
}) {
  if (system === 'doubleDoor') {
    return (
      <g {...target({ kind: 'track' })}>
        <g stroke="#192331" strokeWidth="1.25">
          <path fill={`url(#${id}hatch)`} d="M-74 4H-48V24H-74 M74 4H48V24H74" />
          <path d="M-48 10H48V17H-48Z" fill="#dcecff" />
          <path d="M-48 16V64H-41V16Z M41 16V64H48V16Z" fill="#dcecff" />
          <path d="M0 16A48 48 0 0 1 -48 64 M0 16A48 48 0 0 0 48 64" fill="none" stroke="#0b47d4" strokeDasharray="4 3" />
          <circle cx="-48" cy="16" r="3" fill="#0b47d4" stroke="none" />
          <circle cx="48" cy="16" r="3" fill="#0b47d4" stroke="none" />
        </g>
        <text y="98" textAnchor="middle" fontSize="14" fontWeight="500" fill="#132039">
          {caption}Double swing · {hinge} active
        </text>
        <rect x="-78" width="156" height="83" rx="5" className="drawing-highlight" />
      </g>
    )
  }
  if (system === 'awning') {
    return (
      <g {...target({ kind: 'track' })}>
        <g stroke="#192331" strokeWidth="1.25">
          <path fill={`url(#${id}hatch)`} d="M-24 6H-4V22H-24 M-24 68H-4V84H-24" />
          <path d="M-4 14V76H3V14Z" fill="#dcecff" />
          <path d="M-4 14L38 66L32 71L-4 14Z" fill="#dcecff" />
          <path d="M3 76A62 62 0 0 0 36 67" fill="none" stroke="#0b47d4" strokeDasharray="4 3" />
          <circle cx="-4" cy="14" r="3" fill="#0b47d4" stroke="none" />
        </g>
        <text y="98" textAnchor="middle" fontSize="14" fontWeight="500" fill="#132039">
          {caption}Top-hung outward
        </text>
        <rect x="-40" width="90" height="86" rx="5" className="drawing-highlight" />
      </g>
    )
  }
  return (
    <g {...target({ kind: 'track' })}>
      <g transform={`scale(${hinge === 'right' ? -1 : 1} 1)`} stroke="#192331" strokeWidth="1.25">
        <path fill={`url(#${id}hatch)`} d="M-57 4H-32V24H-57 M57 4H32V24H57" />
        <path d="M-32 10H32V17H-32Z" fill="#dcecff" />
        <path d="M-32 16V78H-25V16Z" fill="#dcecff" />
        <path d="M30 16A62 62 0 0 1 -32 78" fill="none" stroke="#0b47d4" strokeDasharray="4 3" />
        <circle cx="-32" cy="16" r="3" fill="#0b47d4" stroke="none" />
      </g>
      <text y="98" textAnchor="middle" fontSize="14" fontWeight="500" fill="#132039">
        {caption}
        {hinge === 'left' ? 'Left hinge' : 'Right hinge'}
      </text>
      <rect x="-62" width="124" height="83" rx="5" className="drawing-highlight" />
    </g>
  )
}

function PanelNote({ box, index, scale }: { box: PanelBox; index: number; scale: number }) {
  const { glass, sash } = box
  const width = glass.width * scale
  const height = glass.height * scale
  if (width < 20 || height < 54) return null
  const mm = Math.round(sash.width * 10) / 10
  const label = `S${index + 1}`
  const value = `${mm === sash.width ? '' : '≈'}${mm}`
  const detail = `${label} · ${value} mm`
  const inline = width >= detail.length * 6.4 + 8
  const stacked = !inline && height >= 92 && width >= value.length * 6.4 + 6
  const x = (glass.x + glass.width / 2) * scale
  const y = (glass.y + glass.height) * scale - Math.min(13, height * 0.12)
  return (
    <text
      transform={`scale(${1 / scale})`}
      x={x}
      y={y}
      className="drawing-panel-note"
      pointerEvents="none"
      aria-label={detail}
    >
      {inline ? (
        detail
      ) : stacked ? (
        <>
          <tspan x={x} dy="-14">
            {label}
          </tspan>
          <tspan x={x} dy="14">
            {value}
          </tspan>
        </>
      ) : (
        label
      )}
    </text>
  )
}

// Opening-local geometry uses the same millimetres and origin as the BOM.
function Elevation({
  id,
  design,
  scale,
  arrow,
  mode,
  target,
}: {
  id: string
  design: Design
  scale: number
  arrow: number
  mode: DrawingProps['mode']
  target: Target
}) {
  const { width, height, system } = design
  const door = isDoorSystem(system)
  const doubleDoor = system === 'doubleDoor'
  const casement = system === 'casement'
  const awning = system === 'awning'
  const sideHung = isHingedSideSystem(system)
  const slider = isSliderSystem(system)
  const thumbnail = mode === 'thumbnail'
  const opening = frameInside(design)
  const color = finishes[design.finish][0]
  const boxes = panelBoxes(design)
  return (
    <g transform={`scale(${scale})`}>
      <Materials id={id} design={design} scale={scale} />
      <Rail id={id} outside={{ x: 0, y: 0, width, height }} inside={opening} target={target} color={color} />
      {boxes.map((box, index) => {
        const { sash, glass, panel } = box
        if (glass.width <= 0 || glass.height <= 0) return null
        const pick: Target = boxes.length > 2 ? (part) => target({ ...part, index }) : target
        const leafHinge: Panel = doubleDoor ? (index === 0 ? 'left' : 'right') : design.hinge
        const activeLeaf = !doubleDoor || design.hinge === leafHinge
        const grip = awning
          ? {
              x: glass.x,
              y: glass.y + glass.height,
              width: glass.width,
              height: sash.y + sash.height - glass.y - glass.height,
            }
          : (sideHung || doubleDoor ? leafHinge === 'right' : panel === 'left')
            ? { ...sash, width: glass.x - sash.x }
            : { ...sash, x: glass.x + glass.width, width: sash.x + sash.width - glass.x - glass.width }
        return (
          <g key={index} data-panel-index={index}>
            {system !== 'fixed' && (
              <Rail id={id} outside={sash} inside={glass} panel={panel} target={pick} color={color} />
            )}
            <Pane
              id={id}
              box={glass}
              panel={panel}
              frosted={design.glass === 'frosted'}
              target={pick}
              direction={panelDirection(index, boxes.length)}
              arrow={slider && !thumbnail ? arrow : 0}
              mesh={slider && design.mesh}
            />
            {(door || casement) && (
              <DoorHinges
                count={casement ? 2 : hingeCount(design)}
                id={id}
                sash={sash}
                glass={glass}
                hinge={leafHinge}
                target={pick}
                thumbnail={thumbnail}
              />
            )}
            {awning && <AwningSwing id={id} sash={sash} glass={glass} target={pick} thumbnail={thumbnail} />}
            {((sideHung && !thumbnail) || door || (casement && !thumbnail) || (awning && !thumbnail) || (slider && !thumbnail)) &&
              activeLeaf && (
                <Grip
                  id={id}
                  box={grip}
                  panel={panel}
                  handle={design.handle}
                  hinge={awning ? undefined : sideHung || doubleDoor ? leafHinge : undefined}
                  target={pick}
                  scale={scale}
                  finish={design.handleFinish}
                  horizontal={awning}
                />
              )}
            {slider && mode === 'editor' && <PanelNote box={box} index={index} scale={scale} />}
          </g>
        )
      })}
    </g>
  )
}

function OpeningNote({
  index,
  design,
  scale,
  active,
  print,
}: {
  index: number
  design: Design
  scale: number
  active: boolean
  print: boolean
}) {
  const w = design.width * scale
  const h = design.height * scale
  const code = `A${index + 1}`
  const size = `${design.width} × ${design.height} mm`
  const full = !print && w > 170 && h > 94
  const label = full ? `${code} · ${size}` : code
  const width = full ? 136 : code.length === 2 ? 26 : 33
  const ratio = Math.min(1, (w - 2) / (width + 10), (h - 2) / 36)
  if (ratio <= 0) return null
  return (
    <g pointerEvents="none" transform={`scale(${ratio}) translate(6 6)`}>
      <rect width={width} height="20" rx="4" fill={active ? '#044af9' : '#fff'} stroke={active ? '#fff' : '#aebfd3'} />
      <text x={width / 2} y="14" fontSize="11" fontWeight="600" textAnchor="middle" fill={active ? '#fff' : '#29425a'}>
        {label}
      </text>
    </g>
  )
}

function DividerLine({
  id,
  divider,
  scale,
  index,
  onEdit,
}: {
  id: string
  divider: Divider
  scale: number
  index: number
  onEdit?: DrawingProps['onDivider']
}) {
  const vertical = divider.axis === 'vertical'
  const x = divider.x + (vertical ? Math.round(divider.width * divider.ratio) : 0)
  const y = divider.y + (vertical ? 0 : Math.round(divider.height * divider.ratio))
  const length = (vertical ? divider.height : divider.width) * scale
  const inset = Math.min(8, length / 4)
  const label = `Edit ${divider.axis} divider ${index + 1}`
  return (
    <g
      transform={`translate(${x * scale} ${y * scale}) rotate(${vertical ? 90 : 0})`}
      className="drawing-divider"
      data-divider-id={divider.id}
      {...interactive(id, label, onEdit && (() => onEdit(divider.id)))}
    >
      <path d={`M0 0H${length}`} stroke="#ecf3ff" strokeWidth="1" pointerEvents="none" />
      {onEdit && (
        <>
          <path d={`M${inset} 0H${length - inset}`} stroke="transparent" strokeWidth="14" />
          {length >= 40 && (
            <g transform={`translate(${length / 2} 0)`}>
              <rect x="-11" y="-5" width="22" height="10" rx="4" />
              <path d="M-5 0h.1M0 0h.1M5 0h.1" strokeWidth="2" strokeLinecap="round" />
            </g>
          )}
        </>
      )}
    </g>
  )
}

export function WindowDrawing({
  design,
  mode = 'editor',
  selected,
  onSelect,
  onDimension,
  activeOpening,
  onOpening,
  onDivider,
  chooseOpening = false,
  showDimensions = mode !== 'thumbnail',
  showTrack = mode === 'editor',
}: DrawingProps) {
  const id = 'elevation-' + useId().replace(/[^a-z0-9]/gi, '') + '-'
  const ref = useRef<SVGSVGElement>(null)
  const [viewport, setViewport] = useState({ width: 800, height: 700 })
  const editor = mode === 'editor'
  const thumbnail = mode === 'thumbnail'

  // Only measure the editor viewport. All physical sizes come from the design.
  useLayoutEffect(() => {
    const svg = ref.current
    if (!editor || !svg) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) setViewport({ width, height })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [editor])

  const { openings, dividers } = measureLayout(design)
  const split = openings.length > 1
  const active = openings.find((cell) => cell.id === activeOpening) ?? openings[0]
  const activeIndex = openings.indexOf(active)
  const target: Target = (local) => {
    if (!editor || !onSelect || chooseOpening) return {}
    const part = split ? { ...local, openingId: active.id } : local
    const key = partId(part)
    return {
      ...interactive(id + 'part-' + key, partLabel(active.design.system, part), () => onSelect(part)),
      'aria-pressed': selected ? partId(selected) === key : false,
    }
  }
  // Reserve space for legible annotation text independent of millimetre scale.
  const { width, height } = design
  const slider = isSliderSystem(active.design.system)
  const plan = editor && showTrack && active.design.system !== 'fixed'
  const label = designLabel(design).toLowerCase().replace('two-track slider', 'two-panel slider')
  const caption = split ? `A${activeIndex + 1} · ` : ''
  const unit = Math.min(1, Math.max(0.68, Math.min(viewport.width / 650, viewport.height / 600)))
  const top = showDimensions ? 59 * unit : 0
  const bottom = plan ? 139 * unit : 0
  const maxWidth = Math.min(viewport.width * 0.79, viewport.width - top - 23 * unit)
  const fit = Math.min(maxWidth / width, (viewport.height - top - bottom - 23 * unit) / height)
  const scale = editor ? Math.max(0.001, fit) : 325 / Math.max(width, height)
  const w = width * scale
  const h = height * scale
  const pad = showDimensions && !editor ? 56 : 0
  const viewBox = editor ? `0 0 ${viewport.width} ${viewport.height}` : `${-pad} ${-pad} ${w + pad + 2} ${h + pad + 2}`
  const shift = showDimensions ? 12 * unit : 0
  const x = editor ? (viewport.width - w) / 2 + shift : 0
  const y = editor ? (viewport.height - h + top - bottom) / 2 + 5 * unit : 0
  return (
    <svg
      ref={ref}
      width="100%"
      height="100%"
      viewBox={viewBox}
      className="window-drawing"
      role={editor ? 'group' : 'img'}
      aria-label={`${design.code} ${label}, ${width} × ${height} mm`}
    >
      <g transform={`translate(${x} ${y})`}>
        {openings.map((cell, index) => {
          const focused = cell === active
          const select = editor && onOpening && (chooseOpening || !focused)
          const highlight = editor && split && focused && !chooseOpening && !!(onOpening || onSelect)
          const cellId = `${id}cell-${index}-`
          return (
            <g key={cell.id} data-opening-id={cell.id} transform={`translate(${cell.x * scale} ${cell.y * scale})`}>
              <Elevation
                id={cellId}
                design={cell.design}
                scale={scale}
                arrow={(48 * unit) / scale}
                mode={mode}
                target={focused ? target : () => ({})}
              />
              {highlight && (
                <rect
                  width={cell.width * scale}
                  height={cell.height * scale}
                  fill="none"
                  stroke="#044af9"
                  strokeWidth="2.5"
                  pointerEvents="none"
                />
              )}
              {!thumbnail && (split || chooseOpening) && (
                <OpeningNote index={index} design={cell.design} scale={scale} active={highlight} print={!editor} />
              )}
              {select && (
                <g
                  className="drawing-cell"
                  {...interactive(cellId + 'select', `Select opening A${index + 1}`, () => onOpening(cell.id))}
                >
                  <title>{`A${index + 1} · ${designLabel(cell.design)} · ${cell.width} × ${cell.height} mm`}</title>
                  <rect width={cell.width * scale} height={cell.height * scale} />
                </g>
              )}
            </g>
          )
        })}
        {dividers.map((divider, index) => (
          <DividerLine
            key={divider.id}
            id={id + 'divider-' + index}
            divider={divider}
            scale={scale}
            index={index}
            onEdit={editor && !chooseOpening ? onDivider : undefined}
          />
        ))}
        {showDimensions && (
          <>
            <g transform={`translate(${w / 2} 0)`}>
              <Dimension
                id={id}
                axis="width"
                value={width}
                length={w}
                size={unit}
                onEdit={editor ? onDimension : undefined}
              />
            </g>
            <g transform={`translate(0 ${h / 2}) rotate(-90)`}>
              <Dimension
                id={id}
                axis="height"
                value={height}
                length={h}
                size={unit}
                onEdit={editor ? onDimension : undefined}
              />
            </g>
          </>
        )}
        {plan && (
          <g transform={`translate(${w / 2 - (slider ? shift : 0)} ${h + 34 * unit}) scale(${unit})`}>
            {slider ? (
              <Track
                id={`${id}cell-${activeIndex}-`}
                length={Math.max((w * 0.94) / unit, 120)}
                target={target}
                caption={caption}
                count={active.design.panelCount}
                mesh={active.design.mesh}
                tracks={active.design.system === 'slider3' ? 3 : 2}
              />
            ) : (
              <DoorPlan
                id={`${id}cell-${activeIndex}-`}
                hinge={active.design.hinge}
                target={target}
                caption={caption}
                system={active.design.system}
              />
            )}
          </g>
        )}
      </g>
    </svg>
  )
}

// Reuse the editable drawing's track and swing geometry on the elevation schedule.
export function OpeningPlan({ design }: { design: Design }) {
  const id = 'plan-' + useId().replace(/[^a-z0-9]/gi, '') + '-'
  if (design.system === 'fixed') return null
  const slider = isSliderSystem(design.system)
  const label = slider
    ? 'Inside and outside tracks'
    : design.system === 'awning'
      ? 'Top-hung swing'
      : 'Door swing'
  return (
    <svg className="window-drawing" viewBox="-140 -2 280 108" role="img" aria-label={label}>
      <Materials id={id} design={design} scale={1} />
      {slider ? (
        <Track
          id={id}
          length={260}
          count={design.panelCount}
          mesh={design.mesh}
          caption=""
          tracks={design.system === 'slider3' ? 3 : 2}
          target={() => ({})}
        />
      ) : (
        <DoorPlan id={id} hinge={design.hinge} caption="" system={design.system} target={() => ({})} />
      )}
    </svg>
  )
}
