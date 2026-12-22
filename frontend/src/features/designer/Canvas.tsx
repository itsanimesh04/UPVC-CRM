import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { Box, Columns2, Layers, LayoutGrid, Maximize, Minimize, Minus, PanelsTopLeft, Plus, Redo2, Rows2, Scan, SquarePen, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import { getDividers, getOpenings, parseDimension, type Design } from '@shared'
import { useWorkspace } from '@/store'
import { WindowDrawing, type Part } from './WindowDrawing'
import { setProperty } from './Inspector'
import { Materials } from '../pricing/Pricing'
import type { LayoutAction } from './LayoutEditor'

const Viewer = lazy(() => import('./Viewer'))

type InlineEdit = { axis: 'width' | 'height'; bounds: DOMRect }

function Stage({ design, part, selected, draw, activeOpening, onOpening, layout, components }:
  Pick<Props, 'design' | 'part' | 'selected' | 'draw' | 'layout' | 'activeOpening' | 'onOpening' | 'components'>) {
  const [zoom, setZoom] = useState(100)
  const [edit, setEdit] = useState<InlineEdit>()
  const viewport = useRef<HTMLDivElement>(null)
  const openings = getOpenings(design)
  const dividers = getDividers(design)
  const activeIndex = openings.findIndex(o => o.id === activeOpening)
  useLayoutEffect(() => {
    const port = viewport.current!
    port.scrollLeft = (port.scrollWidth - port.clientWidth) / 2
    port.scrollTop = (port.scrollHeight - port.clientHeight) / 2
  }, [zoom])
  return <div className="stage">
    <div className="design-actions" role="group" aria-label="Drawing tools">
      <button onClick={draw} title="Draw frame" aria-label="Draw frame"><SquarePen /><span>Draw frame</span></button>
      <button onClick={() => layout({kind:'split',axis:'vertical'})} title="Split vertically" aria-label="Split vertically"><Columns2 /><span>Vertical</span></button>
      <button onClick={() => layout({kind:'split',axis:'horizontal'})} title="Split horizontally" aria-label="Split horizontally"><Rows2 /><span>Horizontal</span></button>
      <button onClick={() => layout({kind:'templates'})} title="Opening templates" aria-label="Templates"><LayoutGrid /><span>Templates</span></button>
      <button onClick={components} title="Component properties" aria-label="Components"><Layers /><span>Components</span></button>
    </div>
    <div className="stage-scroll" ref={viewport} onScroll={() => setEdit(undefined)}>
      <div className="flex h-full min-h-full w-full min-w-full items-center justify-center"
        style={{ width: Math.max(100,zoom) + '%', height: Math.max(100,zoom) + '%' }}>
        <div className="size-full" style={{ transform: zoom < 100 ? 'scale(' + zoom/100 + ')' : undefined }}>
          <WindowDrawing design={design} selected={selected} onSelect={part} activeOpening={activeOpening}
            onOpening={onOpening} onDivider={id => layout({kind:'divider',id})}
            onDimension={(axis, bounds) => setEdit({ axis, bounds })} />
        </div>
      </div>
    </div>
    {edit && <Input
      className="dimension-edit" aria-label={'Inline ' + edit.axis} autoFocus
      style={{ left: Math.max(60, Math.min(window.innerWidth - 60, edit.bounds.left + edit.bounds.width / 2)),
        top: edit.bounds.top + edit.bounds.height / 2 }}
      defaultValue={design[edit.axis]} onFocus={e => e.target.select()}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.currentTarget.value = String(design[edit.axis]); setEdit(undefined) }
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={e => {
        setProperty(design.id, edit.axis, parseDimension(e.target.value) ?? 0)
        setEdit(undefined)
      }} />}
    <div className="zoom">
      {design.layout && <>
        <select className="max-w-16 cursor-pointer text-xs font-semibold text-primary" aria-label="Active opening"
          value={activeIndex} onChange={e=>onOpening(openings[Number(e.target.value)].id)}>
          {openings.map((o,i) => <option key={o.id} value={i}>A{i+1}</option>)}
        </select>
        <select className="max-w-20 text-xs font-medium" aria-label="Edit divider" value=""
          onChange={e => layout({kind:'divider',id:e.target.value})}>
          <option value="" disabled>Dividers</option>
          {dividers.map((d,i) => <option key={d.id} value={d.id}>{i+1} · {d.axis}</option>)}
        </select>
        <span className="rule" />
      </>}
      <Button size="icon-sm" variant="ghost" aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus /></Button>
      <button className="zoom-value" title="Reset zoom" onClick={() => setZoom(100)}>{zoom}%</button>
      <Button size="icon-sm" variant="ghost" aria-label="Zoom in" disabled={zoom >= 250} onClick={() => setZoom(zoom + 25)}><Plus /></Button>
      <span className="rule" />
      <Button size="icon-sm" variant="ghost" title="Fit to view" aria-label="Fit window" onClick={() => setZoom(100)}><Scan /></Button>
    </div>
  </div>
}

interface Props {
  design: Design
  selected?: Part
  part(p: Part): void
  tab: string
  changeTab(t: string): void
  expand(): void
  expanded: boolean
  pricing(): void
  draw(): void
  activeOpening: string
  components():void
  onOpening(id:string): void
  layout(action: LayoutAction): void
}

export function Canvas({ design, selected, part, tab, changeTab, expanded, expand, pricing, draw, activeOpening, onOpening, layout, components }: Props) {
  const { canUndo, undo, canRedo, redo } = useWorkspace()
  return <Tabs className="canvas" value={tab} onValueChange={changeTab}>
    <div className="tools">
      <TabsList variant="line">
        <TabsTrigger value="design"><PanelsTopLeft />Design</TabsTrigger>
        <TabsTrigger value="model"><Box />3D</TabsTrigger>
        <TabsTrigger value="materials"><Layers />Bill of materials</TabsTrigger>
      </TabsList>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" disabled={!canUndo} onClick={undo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 /></Button>
        <Button variant="ghost" size="icon-sm" disabled={!canRedo} onClick={redo} aria-label="Redo" title="Redo (Ctrl+Y)"><Redo2 /></Button>
        <Button variant="ghost" size="icon-sm" onClick={expand} aria-label={expanded ? 'Exit full screen' : 'Full screen'} title={expanded ? 'Exit full screen' : 'Full screen'}>
          {expanded ? <Minimize /> : <Maximize />}
        </Button>
      </div>
    </div>
    <TabsContent value="design" className="min-h-0">
      <Stage key={design.id} design={design} part={part} selected={selected} draw={draw} components={components}
        activeOpening={activeOpening} onOpening={onOpening} layout={layout} />
    </TabsContent>
    <TabsContent value="model" className="min-h-0">
      <Suspense fallback={<p role="status" className="p-6">Loading 3D view…</p>}>
        <Viewer key={design.id + design.system} design={design} part={part} />
      </Suspense>
    </TabsContent>
    <TabsContent value="materials" className="min-h-0 data-[state=active]:flex">
      <Materials key={design.id} design={design} onPricing={pricing} />
    </TabsContent>
  </Tabs>
}
