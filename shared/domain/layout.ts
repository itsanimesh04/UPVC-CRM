import { isSliderSystem, type Axis, type Design, type LayoutNode, type OpeningNode, type Side } from './model'

export type Rect = { x: number; y: number; width: number; height: number }
export type Opening = Rect & { id: string; design: Design }
export type Divider = Rect & { id: string; axis: Axis; ratio: number }

/** Only these settings belong to an opening. Metadata, finish and quantity belong to the item. */
function settings({ system, panelCount, mesh, profiles, middleProfiles, handle, glass, hinge, picks, seriesId, handleFinish }: Design | OpeningNode) {
  return { system, panelCount, mesh: isSliderSystem(system) && mesh, profiles, middleProfiles, handle, glass, hinge, picks, seriesId, handleFinish }
}

function layoutOf(design: Design): LayoutNode {
  return design.layout ?? { kind: 'opening', id: design.id, ...settings(design) }
}

// TODO: confirm split clearances and rounding. The quote catalog determines whether adjoining rails are shared.
// Round the first edge once. The second child gets the exact remaining millimetres.
function partition(rect: Rect, axis: Axis, ratio: number): [Rect, Rect] {
  if (axis === 'vertical') {
    const width = Math.round(rect.width * ratio)
    return [
      { ...rect, width },
      { ...rect, x: rect.x + width, width: rect.width - width },
    ]
  }
  const height = Math.round(rect.height * ratio)
  return [
    { ...rect, height },
    { ...rect, y: rect.y + height, height: rect.height - height },
  ]
}

export function measureLayout(design: Design) {
  const { layout: _layout, ...base } = design
  const openings: Opening[] = []
  const dividers: Divider[] = []
  function visit(node: LayoutNode, rect: Rect) {
    const { id } = node
    if (node.kind === 'opening') {
      const { width, height } = rect
      const inner:Side[] = []
      if (design.layout && design.shop?.shared) {
        if (rect.x > 0) inner.push('left')
        if (rect.y > 0) inner.push('top')
        if (rect.x + width < design.width) inner.push('right')
        if (rect.y + height < design.height) inner.push('bottom')
      }
      openings.push({
        id, ...rect,
        design: { ...base, ...settings(node), id, width, height, ...(inner.length ? {inner} : {}) },
      })
      return
    }
    const { axis, ratio } = node
    dividers.push({ id, ...rect, axis, ratio })
    const [first, second] = partition(rect, axis, ratio)
    visit(node.first, first)
    visit(node.second, second)
  }
  visit(layoutOf(design), { x: 0, y: 0, width: design.width, height: design.height })
  return { openings, dividers }
}

export function getOpenings(design: Design): Opening[] {
  return measureLayout(design).openings
}

export function getDividers(design: Design): Divider[] {
  return measureLayout(design).dividers
}

function firstOpening(node: LayoutNode): OpeningNode {
  return node.kind === 'opening' ? node : firstOpening(node.first)
}

// Produce a proposed document. Call validateDesign before committing it to history.
function editLayout(design: Design, id: string, change: (node: LayoutNode) => LayoutNode): Design {
  function edit(node: LayoutNode): LayoutNode {
    if (node.id === id) return change(node)
    if (node.kind === 'opening') return node
    const first = edit(node.first)
    if (first !== node.first) return { ...node, first }
    const second = edit(node.second)
    return second === node.second ? node : { ...node, second }
  }
  const tree = layoutOf(design)
  const next = edit(tree)
  if (tree === next) return design
  const { layout: _layout, ...base } = design
  const result = { ...base, ...settings(firstOpening(next)) }
  return next.kind === 'opening' ? result : { ...result, layout: next }
}

export function splitOpening(design: Design, id: string, axis: Axis, ratio = 0.5): Design {
  return editLayout(design, id, node => node.kind === 'opening' ? {
    kind: 'split', id: crypto.randomUUID(), axis, ratio,
    first: node, second: { ...structuredClone(node), id: crypto.randomUUID() },
  } : node)
}

export function mergeDivider(design: Design, id: string): Design {
  return editLayout(design, id, firstOpening)
}

export function resizeDivider(design: Design, id: string, ratio: number): Design {
  return editLayout(design, id, node => node.kind === 'split' ? { ...node, ratio } : node)
}

export function updateOpening(design: Design, id: string, changes: Partial<Design>): Design {
  return editLayout(design, id, node => {
    if (node.kind === 'split') return node
    const next = settings({ ...node, ...changes })
    if (next.system !== node.system && next.seriesId === node.seriesId) {
      next.seriesId = undefined
      next.picks = undefined
    } else if (node.picks && changes.picks === undefined) {
      const picks = {...node.picks}
      if (next.glass !== node.glass) delete picks.glass
      if (next.handle !== node.handle) delete picks.handle
      if (next.panelCount !== node.panelCount) {
        for (const key of Object.keys(picks)) if (key.startsWith('sash-') || key.startsWith('steel-sash-')) delete picks[key]
      }
      next.picks = picks
    }
    return { ...node, ...next }
  })
}

/** Copies from quote items and templates must not share nested IDs or editable data. */
export function cloneDesign(design: Design, code = design.code, id: string = crypto.randomUUID()): Design {
  const copy = structuredClone(design)
  copy.id = id
  copy.code = code
  function rekey(node: LayoutNode) {
    node.id = node.id === design.id ? id : crypto.randomUUID()
    if (node.kind === 'split') {
      rekey(node.first)
      rekey(node.second)
    }
  }
  if (copy.layout) rekey(copy.layout)
  return copy
}
