import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
  type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  frameInside,
  getOpenings,
  hingeCount,
  isDoorSystem,
  isHingedSideSystem,
  isSliderSystem,
  panelBoxes,
  sides,
  type Design,
  type Panel,
  type PanelBox,
  type Rect,
  type Side,
} from '@shared'
import { finishes, panes, partId, type Part } from './WindowDrawing'

// Domain boxes start at the top left, Three.js uses +Y up. All lengths stay in mm.
function add(parent: Group, part: Part, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material)
  mesh.name = partId(part)
  mesh.userData.part = part
  mesh.position.set(x, -y, z)
  mesh.receiveShadow = true
  mesh.castShadow = !material.transparent
  parent.add(mesh)
  return mesh
}

function block(
  parent: Group,
  part: Part,
  material: Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  radius = 1,
) {
  const geometry = new RoundedBoxGeometry(w, h, d, radius > 3 ? 3 : 1, radius)
  return add(parent, part, geometry, material, x, y, z)
}

function corners({ x, y, width, height }: Rect) {
  const tl = new Vector2(x, -y),
    tr = new Vector2(x + width, -y)
  const bl = new Vector2(x, -y - height),
    br = new Vector2(x + width, -y - height)
  return { top: [tl, tr], right: [tr, br], bottom: [br, bl], left: [bl, tl] }
}

// Sweep each section between the same two mitre lines as the SVG. The beads
// and reveals remain continuous when different profiles meet at a corner.
function rail(outer: Rect, inner: Rect, side: Side, depth: number, palette: Color[]) {
  const [a, b] = corners(outer)[side]
  const [c, d] = corners(inner)[side]
  const half = depth / 2
  // Stations are [fraction from outer to inner edge, z, finish tone].
  const section = [
    [0, half - 3, 3],
    [0.06, half, 2],
    [0.12, half, 1],
    [0.72, half, 0],
    [0.74, half - 2, 0],
    [0.78, half - 2, 3],
    [0.81, half, 2],
    [0.9, half, 1],
    [0.97, half - 6, 0],
    [1, half - 6, 0],
    [1, 6 - half, 1],
    [0.91, -half, 2],
    [0.06, -half, 1],
    [0, 3 - half, 1],
  ].map(([t, z, tone]) => ({
    start: [...a.clone().lerp(c, t).toArray(), z],
    end: [...b.clone().lerp(d, t).toArray(), z],
    color: palette[tone],
  }))
  const vertices: number[] = []
  const colors: number[] = []
  section.forEach(({ start, end, color }, index) => {
    const next = section[(index + 1) % section.length]
    vertices.push(...start, ...next.start, ...next.end, ...start, ...next.end, ...end)
    for (let v = 0; v < 6; v++) colors.push(color.r, color.g, color.b)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

// A softly reflected sky gradient baked into the vertices. No environment
// downloads, DOM canvas, extra transparent layers or texture lifecycles.
function glazing(glass: Design['glass'], box: Rect) {
  const geometry = new BoxGeometry(box.width, box.height, 6, 28, 28)
  const [top, middle, bottom] = panes[glass].map((hex) => new Color(hex))
  const white = new Color(0xffffff)
  const positions = geometry.getAttribute('position')
  const colors: number[] = []
  for (let i = 0; i < positions.count; i++) {
    const u = 0.5 + positions.getX(i) / box.width
    const v = 0.5 - positions.getY(i) / box.height
    const color = v < 0.5 ? top.clone().lerp(middle, v * 2) : middle.clone().lerp(bottom, v * 2 - 1)
    const stripe = u + v * 0.85
    const shine = Math.max(0, 1 - Math.abs(stripe - 0.82) * 5, 0.55 - Math.abs(stripe - 0.54) * 12)
    color.lerp(white, shine * (glass === 'frosted' ? 0.07 : 0.53) * (1 - 0.75 * v))
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

function handle(
  parent: Group,
  design: Design,
  { panel, sash, glass }: PanelBox,
  front: number,
  metal: Material,
  seal: Material,
  leafHinge?: Panel,
) {
  const part: Part = { kind: 'handle', panel }
  if (design.system === 'awning') {
    const gap = sash.y + sash.height - glass.y - glass.height
    const x = sash.x + sash.width / 2
    const y = sash.y + sash.height - gap / 2
    const width = Math.min(29, gap * 0.76)
    block(parent, part, seal, x, y, front + 1, 120, width + 3, 4, 5)
    block(parent, part, metal, x, y, front + 4, 116, width, 6, 5)
    block(parent, part, seal, x, y, front + 7, 84, 14, 3, 4)
    return
  }
  const hinged = isHingedSideSystem(design.system) || design.system === 'doubleDoor'
  const effectiveHinge = leafHinge ?? design.hinge
  const right = hinged ? effectiveHinge === 'left' : panel === 'right'
  const edge = right ? sash.x + sash.width : sash.x
  const gap = right ? edge - glass.x - glass.width : glass.x - edge
  const x = edge + ((right ? -1 : 1) * gap) / 2
  const y = sash.y + sash.height / 2
  const width = Math.min(29, gap * 0.76)
  const plate = (material: Material, dy: number, dz: number, w: number, h: number, d: number) =>
    block(parent, part, material, x, y + dy, front + dz, w, h, d, 5)
  plate(seal, 0, 1, width + 3, 161, 4)
  plate(metal, 0, 4, width, 158, 6)
  if (design.handle === 'lever') {
    const offset = hinged ? 0 : -40
    const post = add(parent, part, new CylinderGeometry(13, 13, 17, 16), metal, x, y + offset, front + 15)
    post.rotation.x = Math.PI / 2
    const dx = (right ? -1 : 1) * (hinged ? 56 : 16)
    block(parent, part, metal, x + dx, y + offset, front + 23, hinged ? 136 : 52, 20, 14, 6)
    if (!hinged) block(parent, part, metal, x + 2 * dx, y + 15, front + 23, 18, 108, 14, 6)
  } else {
    plate(seal, 0, 7, 14, design.handle === 'pull' ? 102 : 118, 3)
    if (design.handle === 'latch') plate(metal, -26, 10, 18, 36, 9)
  }
}

// A single mesh keeps the illustrative screen grid inexpensive and pickable.
function screenGrid({ width, height }: Rect) {
  const vertices: number[] = []
  function strip(x: number, y: number, w: number, h: number) {
    vertices.push(x, y, 0, x + w, y, 0, x + w, y + h, 0, x, y, 0, x + w, y + h, 0, x, y + h, 0)
  }
  for (let x = 12; x < width - 1; x += 16) strip(x, 0, 1, height)
  for (let y = 12; y < height - 1; y += 16) strip(0, y, width, 1)
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3))
}

function identify(group: Group, changes: Pick<Part, 'openingId' | 'index'>) {
  group.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const part = { ...node.userData.part, ...changes }
    node.userData.part = part
    node.name = partId(part)
  })
}

function buildHinges(
  frame: Group,
  opening: Rect,
  hinge: Panel,
  count: number,
  metal: Material,
  seal: Material,
) {
  const axis = hinge === 'left' ? opening.x : opening.x + opening.width
  const barrel = Math.min(100, opening.height / (count * 2))
  for (let i = 0; i < count; i++) {
    const y = opening.y + (opening.height * (i + 0.5)) / count
    const joint: Part = { kind: 'track', side: hinge }
    block(frame, joint, metal, axis + (hinge === 'left' ? -11 : 11), y, 46, 21, barrel, 24, 3)
    add(frame, joint, new CylinderGeometry(13, 13, barrel, 16), metal, axis, y, 61)
    for (const offset of [-1, 1]) {
      add(frame, joint, new CylinderGeometry(13.5, 13.5, 3, 16), seal, axis, y + (offset * barrel) / 6, 61)
    }
  }
}

// TODO: confirm extrusion depths, hinge offsets and travel limits with a fabricator.
function buildFrame(design: Design) {
  const { width, height, system, hinge } = design
  const slider = isSliderSystem(system)
  const threeTrack = system === 'slider3'
  const door = isDoorSystem(system)
  const doubleDoor = system === 'doubleDoor'
  const casement = system === 'casement'
  const awning = system === 'awning'
  const sideHung = isHingedSideSystem(system)
  const group = new Group()
  const frame = new Group()
  frame.position.set(-width / 2, height / 2, 0)
  group.add(frame)
  const palette = finishes[design.finish].map((hex) => new Color(hex))
  const enamel = new MeshStandardMaterial({ vertexColors: true, metalness: 0.21, roughness: 0.38 })
  const metal = new MeshStandardMaterial({ color: '#cad1da', metalness: 0.46, roughness: 0.28 })
  const handleMetal = design.handleFinish
    ? new MeshStandardMaterial({ color: finishes[design.handleFinish][2], metalness: 0.4, roughness: 0.38 })
    : metal
  const seal = new MeshStandardMaterial({ color: '#192432', roughness: 0.84 })
  const pane = new MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: design.glass === 'frosted' ? 0.8 : 0.18,
    opacity: { clear: 0.64, tinted: 0.82, frosted: 0.94 }[design.glass],
  })
  const opening = frameInside(design)
  const full = { x: 0, y: 0, width, height }
  const frameDepth = threeTrack ? 156 : slider ? 124 : 72
  for (const side of sides) {
    add(frame, { kind: 'frame', side }, rail(full, opening, side, frameDepth, palette), enamel)
  }

  const movingLeft = new Group()
  const movingRight = new Group()
  frame.add(movingLeft, movingRight)

  if (slider) {
    const zBase = threeTrack ? 72 : 61
    if (design.mesh) {
      const mesh = new MeshBasicMaterial({ color: '#46546a', transparent: true, opacity: 0.6, side: DoubleSide })
      add(frame, { kind: 'track' }, screenGrid(opening), mesh, opening.x, opening.y + opening.height, -zBase)
    }
    const trackZ = threeTrack ? [-56, 0, 56] : [-57, 0, 57]
    for (const y of [opening.y, opening.y + opening.height]) {
      for (const z of trackZ) {
        block(frame, { kind: 'track' }, metal, opening.x + opening.width / 2, y, z, opening.width, 16, 6)
      }
    }
  }
  if (sideHung) {
    const axis = hinge === 'left' ? opening.x : opening.x + opening.width
    movingLeft.position.set(axis, -height / 2, 61)
    buildHinges(frame, opening, hinge, casement ? 2 : hingeCount(design), metal, seal)
    if (door) {
      block(
        frame,
        { kind: 'track' },
        metal,
        opening.x + opening.width / 2,
        opening.y + opening.height + 7,
        38,
        opening.width,
        14,
        6,
      )
    }
  } else if (doubleDoor) {
    movingLeft.position.set(opening.x, -height / 2, 61)
    movingRight.position.set(opening.x + opening.width, -height / 2, 61)
    const count = hingeCount(design)
    buildHinges(frame, opening, 'left', count, metal, seal)
    buildHinges(frame, opening, 'right', count, metal, seal)
    block(
      frame,
      { kind: 'track' },
      metal,
      opening.x + opening.width / 2,
      opening.y + opening.height + 7,
      38,
      opening.width,
      14,
      6,
    )
  } else if (awning) {
    movingLeft.position.set(opening.x + opening.width / 2, -opening.y, 48)
    for (const f of [0.25, 0.75]) {
      block(frame, { kind: 'track' }, metal, opening.x + opening.width * f, opening.y, 34, 60, 14, 18, 3)
    }
  }

  const panels = panelBoxes(design)
  for (const [index, box] of panels.entries()) {
    const { panel, sash, glass } = box
    const leaf = new Group()
    if (sideHung) {
      leaf.position.copy(movingLeft.position).multiplyScalar(-1)
      leaf.position.z += 32
    } else if (doubleDoor) {
      const pivot = index === 0 ? movingLeft : movingRight
      leaf.position.copy(pivot.position).multiplyScalar(-1)
      leaf.position.z += 32
    } else if (awning) {
      leaf.position.copy(movingLeft.position).multiplyScalar(-1)
      leaf.position.z += 24
    } else if (threeTrack) {
      const lane = index % 3
      leaf.position.z = lane === 0 ? 42 : lane === 1 ? 0 : -42
    } else if (slider) {
      leaf.position.z = index % 2 === 0 ? 35 : -35
    }

    const movableSlider = slider && (index === 0 || (threeTrack && index === 1))
    const parent =
      doubleDoor && index === 1 ? movingRight : sideHung || doubleDoor || awning || movableSlider ? movingLeft : frame
    parent.add(leaf)

    if (system !== 'fixed') {
      const depth = slider ? 36 : 48
      for (const side of sides) {
        add(leaf, { kind: 'sash', panel, side }, rail(sash, glass, side, depth, palette), enamel)
      }
      const leafHinge: Panel | undefined = doubleDoor ? (index === 0 ? 'left' : 'right') : undefined
      const activeLeaf = !doubleDoor || hinge === leafHinge
      if (activeLeaf) handle(leaf, design, box, depth / 2, handleMetal, seal, leafHinge)
    }
    add(
      leaf,
      { kind: 'glass', panel },
      glazing(design.glass, glass),
      pane,
      glass.x + glass.width / 2,
      glass.y + glass.height / 2,
    )
    if (panels.length > 2) identify(leaf, { index })
  }

  function setOpening(fraction: number) {
    const t = MathUtils.clamp(fraction, 0, 1)
    if (slider) movingLeft.position.x = t * (panels[0].sash.width - 32)
    if (sideHung) movingLeft.rotation.y = MathUtils.degToRad((hinge === 'left' ? -70 : 70) * t)
    if (doubleDoor) {
      movingLeft.rotation.y = MathUtils.degToRad(-70 * t)
      movingRight.rotation.y = MathUtils.degToRad(70 * t)
    }
    if (awning) movingLeft.rotation.x = MathUtils.degToRad(-45 * t)
    group.updateMatrixWorld(true)
  }
  setOpening(0)
  return { group, setOpening }
}

export function buildAssembly(design: Design) {
  if (!design.layout) return buildFrame(design)
  const group = new Group()
  const frames = getOpenings(design).map((o) => {
    const frame = buildFrame(o.design)
    frame.group.position.set(o.x + (o.width - design.width) / 2, (design.height - o.height) / 2 - o.y, 0)
    identify(frame.group, { openingId: o.id })
    group.add(frame.group)
    return frame
  })
  group.updateMatrixWorld(true)
  return {
    group,
    setOpening(fraction: number) {
      for (const frame of frames) frame.setOpening(fraction)
    },
  }
}
