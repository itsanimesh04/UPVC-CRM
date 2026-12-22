import { useLayoutEffect, useRef, useState } from 'react'
import {
  DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, Raycaster, Scene, Spherical,
  Vector2, WebGLRenderer, type BufferGeometry, type Material,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { designLabel, getOpenings, type Design } from '@shared'
import { buildAssembly } from './assembly'
import { partLabel, type Part } from './WindowDrawing'

type Assembly = ReturnType<typeof buildAssembly>

function disposeAssembly({ group }: Assembly) {
  const materials = new Set<Material>()
  const geometries = new Set<BufferGeometry>()
  group.traverse(node => {
    if (!(node instanceof Mesh)) return
    geometries.add(node.geometry)
    for (const material of [node.material].flat()) materials.add(material)
  })
  group.removeFromParent()
  geometries.forEach(g => g.dispose())
  materials.forEach(m => m.dispose())
}

// Render on changes only. Orbit, zoom and opening percentage never modify the quote.
function createViewer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 40000)
  const scene = new Scene()
  const light = new DirectionalLight(0xfff9ed, 2)
  light.position.set(-3, 5, 4)
  scene.add(new HemisphereLight(0xffffff, 0xd9e3fa, 2.1), light)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minZoom = .5
  controls.maxZoom = 4
  controls.minPolarAngle = .1
  controls.maxPolarAngle = Math.PI - .1
  const ray = new Raycaster()
  let model: Assembly | undefined
  let current: Design
  const render = () => renderer.render(scene, camera)

  function resize() {
    const { clientHeight: height, clientWidth: width } = canvas
    if (!current || !width || !height) return
    renderer.setSize(width, height, false)
    const aspect = width / height
    const half = Math.max(current.height, current.width / aspect) * .65
    camera.left = -half * aspect
    camera.right = half * aspect
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
    render()
  }

  function reset() {
    const leftHinge = current.system === 'door' && current.hinge === 'left'
    camera.position.set(leftHinge ? -5500 : 5500, 2750, 10000)
    camera.zoom = 1
    controls.update()
    resize()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  controls.addEventListener('change', render)
  return {
    reset,
    update(design: Design) {
      const changed = current?.system !== design.system || current.hinge !== design.hinge
      if (model) disposeAssembly(model)
      current = design
      model = buildAssembly(design)
      scene.add(model.group)
      if (changed) reset()
      else resize()
    },
    open(fraction: number) {
      model?.setOpening(fraction)
      render()
    },
    pick(x: number, y: number): Part | undefined {
      if (!model) return
      const rect = canvas.getBoundingClientRect()
      ray.setFromCamera(new Vector2(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height), camera)
      return ray.intersectObject(model.group).find(hit => hit.object.userData.part)?.object.userData.part
    },
    rotate(key: string) {
      const view = new Spherical().setFromVector3(camera.position)
      if (key === 'ArrowUp' || key === 'ArrowDown') view.phi += key === 'ArrowUp' ? -.15 : .15
      else view.theta += key === 'ArrowLeft' ? -.15 : .15
      camera.position.setFromSpherical(view.makeSafe())
      controls.update()
    },
    dispose() {
      observer.disconnect()
      controls.dispose()
      if (model) disposeAssembly(model)
      renderer.dispose()
    },
  }
}

export default function Viewer({ design, part }: { design: Design; part(p: Part): void }) {
  const openings = getOpenings(design)
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<ReturnType<typeof createViewer>>(undefined)
  const start = useRef<{x: number; y: number} | undefined>(undefined)
  const [unsupported, setUnsupported] = useState(false)
  const [opening, setOpening] = useState(0)

  useLayoutEffect(() => {
    const instance = createViewer(canvas.current!)
    if (!instance) { setUnsupported(true); return }
    viewer.current = instance
    return () => { instance.dispose(); viewer.current = undefined }
  }, [])
  useLayoutEffect(() => { viewer.current?.update(design) }, [design])
  useLayoutEffect(() => { viewer.current?.open(opening / 100) }, [design, opening])

  if (unsupported) return <p role="status" className="p-6">
    This browser does not support WebGL 2. Use the Design tab to view and edit the drawing.
  </p>
  return <div className="flex h-full flex-col bg-linear-to-t from-slate-200 via-slate-50 to-white">
    <div className="flex items-center justify-between gap-2 px-4 pt-3 text-xs">
      <div>
        <strong>{designLabel(design)} · {design.width} × {design.height} mm</strong>
        <p className="mt-1 text-muted-foreground">Drag or use arrow keys to rotate. Click a part to edit.</p>
      </div>
      <Button variant="outline" size="icon-sm" title="Reset view" aria-label="Reset view"
        onClick={() => { setOpening(0); viewer.current?.reset() }}><RotateCcw /></Button>
    </div>
    <canvas ref={canvas} tabIndex={0} role="img"
      aria-label={`3D model of ${design.code}, ${design.width} × ${design.height} mm`}
      className="min-h-0 w-full flex-1 cursor-grab active:cursor-grabbing"
      onKeyDown={e => {
        if (e.key.startsWith('Arrow')) { e.preventDefault(); viewer.current?.rotate(e.key) }
      }}
      onPointerDown={e => { start.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined }}
      onPointerMove={e => {
        if (e.buttons) return
        const hit = viewer.current?.pick(e.clientX, e.clientY)
        const selected = openings.find(o => o.id === hit?.openingId)
        e.currentTarget.title = hit ? partLabel(selected?.design.system ?? design.system, hit) : ''
        e.currentTarget.style.cursor = hit ? 'pointer' : ''
      }}
      onPointerUp={e => {
        const point = start.current
        start.current = undefined
        if (!point || Math.hypot(e.clientX - point.x, e.clientY - point.y) > 4) return
        const hit = viewer.current?.pick(e.clientX, e.clientY)
        if (hit) part(hit)
      }} />
    {openings.some(o => o.design.system !== 'fixed') && <label className="mx-auto mb-5 flex max-w-full items-center gap-3 rounded-lg border bg-white px-4 py-2 text-sm font-medium shadow-sm">
      Opening
      <input type="range" aria-label="Opening" value={opening} onChange={e => setOpening(Number(e.target.value))}
        className="w-32 accent-primary sm:w-40" />
      <span className="w-10 text-right tabular-nums">{opening}%</span>
    </label>}
  </div>
}
