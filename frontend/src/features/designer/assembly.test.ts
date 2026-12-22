import { Box3, Mesh, Vector3, type Group } from 'three'
import { describe, expect, it } from 'vitest'
import {
  designPanels, frameWidth, getOpenings, makeDesign, panelBoxes, panelGeometry,
  sides, splitOpening, updateOpening, type System,
} from '@shared'
import { partId } from './WindowDrawing'
import { buildAssembly } from './assembly'

function bounds(group: Group, name: string) {
  const box = new Box3()
  group.traverse(node => {
    if (node instanceof Mesh && node.name === name) box.expandByObject(node, true)
  })
  expect(box.isEmpty()).toBe(false)
  return box
}

const center = (group: Group, name: string) => bounds(group, name).getCenter(new Vector3())

describe('3D assembly and SVG correspondence', () => {
  it('maps mixed-frame parts to their SVG opening and panel at their exact offsets', () => {
    const item = { ...makeDesign('C01','fixed'), width: 3000, height: 2400 }
    let layout = splitOpening(item, item.id, 'horizontal', 1/6)
    layout = splitOpening(layout, getOpenings(layout)[1].id, 'vertical', .7)
    const [top, slider, door] = getOpenings(layout)
    layout = updateOpening(layout, slider.id, { system:'slider', mesh:true, panelCount:3 })
    layout = updateOpening(layout, door.id, { system:'door', hinge:'right' })
    const { group, setOpening } = buildAssembly(layout)
    const frame = new Box3().setFromObject(group)
    expect(frame.getSize(new Vector3()).toArray().slice(0,2)).toEqual([3000,2400])
    for (const o of getOpenings(layout)) {
      const panels = panelBoxes(o.design)
      for (const [i, { glass, panel }] of panels.entries()) {
        const name = partId({ kind:'glass', panel, openingId:o.id, index: panels.length > 2 ? i : undefined })
        const pane = bounds(group, name)
        expect(pane.min.x).toBeCloseTo(o.x + glass.x - item.width/2)
        expect(pane.max.y).toBeCloseTo(item.height/2 - o.y - glass.y)
      }
    }
    const fixed = center(group, top.id + '-glass-left')
    const sliding = center(group, slider.id + '-glass-left-0')
    const hinged = center(group, door.id + '-glass-left')
    const tracks = bounds(group, slider.id + '-track')
    expect(tracks.min.z).toBe(-61)
    setOpening(1)
    expect(center(group, top.id + '-glass-left')).toEqual(fixed)
    expect(center(group, slider.id + '-glass-left-0').x).toBeGreaterThan(sliding.x)
    expect(center(group, door.id + '-glass-left').z).toBeGreaterThan(hinged.z)
    group.traverse(node => {
      if (node instanceof Mesh) expect(node.name).toBe(partId(node.userData.part))
    })
  })

  it.each(['slider', 'fixed', 'door'] as System[])('keeps frame, glass and part identities for %s', system => {
    const design = makeDesign('D01', system)
    design.width = 1551
    design.height = 2003
    design.profiles.left.top = 'heavy'
    design.profiles.left.right = 'slim'
    const { group } = buildAssembly(design)
    const frame = bounds(group, 'frame-top').union(bounds(group,'frame-bottom'))
    expect(frame.getCenter(new Vector3()).length()).toBe(0)
    expect(frame.max.x - frame.min.x).toBe(1551)
    expect(frame.max.y - frame.min.y).toBe(2003)

    const expected = new Set(sides.map(s=>'frame-'+s))
    if (system !== 'fixed') expected.add('track')
    if (system === 'door') expected.add('track-left')
    for (const panel of designPanels(design)) {
      const { glass } = panelGeometry(design, panel)
      const box = bounds(group, 'glass-' + panel)
      expect(box.min.x).toBe(glass.x - design.width / 2)
      expect(box.max.y).toBe(design.height / 2 - glass.y)
      expect(box.max.x - box.min.x).toBe(glass.width)
      expect(box.max.y - box.min.y).toBe(glass.height)
      expect(box.max.z - box.min.z).toBe(6)
      expected.add('glass-' + panel)
      if (system === 'fixed') continue
      expected.add('handle-' + panel)
      sides.forEach(side => expected.add(`sash-${panel}-${side}`))
    }
    const names = new Set<string>()
    group.traverse(node => {
      if (!(node instanceof Mesh)) return
      expect(node.name).toBe(partId(node.userData.part))
      names.add(node.name)
    })
    expect(names).toEqual(expected)
  })

  it('slides the left leaf as one unit, keeping the other track clear and both heights fixed', () => {
    const { group, setOpening } = buildAssembly(makeDesign('W01'))
    const left = center(group, 'glass-left')
    const handle = center(group, 'handle-left')
    const right = center(group, 'glass-right')
    expect(left.z).toBeGreaterThan(right.z)
    setOpening(.5)
    const halfway = center(group, 'glass-left').x - left.x
    setOpening(1)
    const movement = center(group, 'glass-left').sub(left)
    expect(movement.toArray()).toEqual([2 * halfway, 0, 0])
    expect(movement.x).toBeGreaterThan(.9 * (right.x - left.x))
    expect(movement.x).toBeLessThan(right.x - left.x)
    expect(center(group, 'handle-left').sub(handle)).toEqual(movement)
    expect(center(group, 'glass-right')).toEqual(right)
    setOpening(0)
    expect(center(group, 'glass-left')).toEqual(left)
  })

  it.each(['left', 'right'] as const)('swings outward around the stationary %s hinge and closes exactly', hinge => {
    const design = makeDesign('D01', 'door')
    design.hinge = hinge
    const { group, setOpening } = buildAssembly(design)
    const sign = hinge === 'left' ? -1 : 1
    const joint = bounds(group, 'track-' + hinge)
    const pivot = new Vector3(sign * (design.width / 2 - frameWidth), 0, 61)
    // Track the same physical point on the mounting plate throughout the swing.
    // A bounding box centre moves relative to the asymmetric lever as it turns.
    const plate = group.getObjectByName('handle-left')!
    const handle = plate.getWorldPosition(new Vector3())
    expect(joint.containsPoint(pivot)).toBe(true)
    expect(handle.x * sign).toBeLessThan(0)
    setOpening(1)
    expect(bounds(group, 'track-' + hinge)).toEqual(joint)
    const open = plate.getWorldPosition(new Vector3())
    const angle = sign * 70 * Math.PI / 180
    const { x, z } = handle.clone().sub(pivot)
    expect(open.x).toBeCloseTo(pivot.x + x * Math.cos(angle) + z * Math.sin(angle), 5)
    expect(open.z).toBeCloseTo(pivot.z - x * Math.sin(angle) + z * Math.cos(angle), 5)
    expect(open.x * sign).toBeGreaterThan(0)
    expect(open.y).toBe(handle.y)
    setOpening(0)
    expect(plate.getWorldPosition(new Vector3())).toEqual(handle)
  })

  it('leaves a fixed light stationary', () => {
    const { group, setOpening } = buildAssembly(makeDesign('W01', 'fixed'))
    const closed = bounds(group, 'glass-left')
    setOpening(1)
    expect(bounds(group, 'glass-left')).toEqual(closed)
  })
})
