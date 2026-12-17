/**
 * gallery-paper-torus — a flat torus you can fold from paper.
 *
 * Two eight-vertex polyhedral tori that are exactly flat (every cone angle 2π, to ~1e-15)
 * and embedded: the square torus (τ̂ = i, triangulation v8-7) and the hexagonal torus
 * (τ̂ = ρ = e^{iπ/3}, triangulation v8-3). These are the configurations the repo's moduli
 * views star as the square and hexagonal tori (demos/torus-moduli/data).
 *
 * One control: unfold. The torus rests on the table on one of its own convex-hull faces. It is
 * cut along just two edge loops meeting at one vertex, so the paper stays ONE sheet, and the
 * sheet opens with every crease moving at once, each triangle rigid and every edge length
 * fixed in every frame, until it lies flat as its net (data/fold-*.json, computed offline by
 * a constrained flow; the cut is the one of the compact one-sheet cuts whose opening passes
 * the paper through itself least — briefly, at the start, which we accept). The card is printed with a lattice grid in coordinates of ℝ²/Λ, so the printed
 * lines run straight across every fold; the two lattice generators are printed as closed
 * geodesics (the loops toggle), which stay straight lines in the net.
 *
 * Opens on the type-6 torus with the large see-through hole; square and hexagonal are the other chips.
 * URL: ?shape=hole|square|hexagonal, ?fold=<0..1> (freeze the unfolding, for stills), ?loops=0, ?look=dark.
 */
import { byId } from '../_gallery/eight'
import * as THREE from 'three'
import { measure } from '@core/search/measure.ts'

import { addBar, inksFor, installHouseStyle, lookFromUrl } from '../_gallery/house'
import { ease, PaperModel, paperInks } from '../_gallery/paper'
import { makeStage } from '../_gallery/stage'
import squareCsv from './data/square-v8-7.csv?raw'
import hexCsv from './data/hexagonal-v8-3.csv?raw'
// one-piece folding motions (cut along two edge loops, all creases at once; see the header)
import squareFold from './data/fold-square.json'
import hexFold from './data/fold-hexagonal.json'
// the type-6 torus with the large see-through hole (data/flat-embedded/type-6.csv row 4; flat to
// 1e-14, embedded, τ = −0.2886 + 1.3646i), from ~/Desktop/flat-torus-type6-hole.md
import holeCsv from './data/hole-v8-6.csv?raw'
import holeFold from './data/fold-hole.json'

const LOOK = lookFromUrl()
const params = new URLSearchParams(location.search)
const FROZEN = params.has('fold') ? Math.min(1, Math.max(0, Number(params.get('fold')))) : null

const parse = (csv: string) => Float64Array.from(csv.trim().split('\n')[0].split(',').slice(0, 24), Number)
const SHAPES = [
  { key: 'hole', label: 'with a hole', triang: byId('v8-6'), positions: parse(holeCsv), fold: holeFold },
  { key: 'square', label: 'square', triang: byId('v8-7'), positions: parse(squareCsv), fold: squareFold },
  { key: 'hexagonal', label: 'hexagonal', triang: byId('v8-3'), positions: parse(hexCsv), fold: hexFold },
]

installHouseStyle(LOOK)

const stage = makeStage(LOOK)

// ── the model ────────────────────────────────────────────────────────────────

let model: PaperModel | null = null
let shapeIndex = Math.max(0, SHAPES.findIndex((s) => s.key === (params.get('shape') ?? 'hole')))
let unfold = FROZEN ?? 0
let loops = params.get('loops') !== '0'
// framing at the two ends of the unfolding
const ends = { c0: new THREE.Vector3(), r0: 1, c1: new THREE.Vector3(), r1: 1 }
const SAMPLES = 60
let reach: number[] = []
const smooth = (a: number, b: number, x: number) => ease((x - a) / (b - a))
const target = new THREE.Vector3()
function targetAt(u: number, out: THREE.Vector3): THREE.Vector3 { return out.lerpVectors(ends.c0, ends.c1, smooth(0, 0.85, u)) }
function reachAt(u: number): number {
  const x = u * SAMPLES, k = Math.min(SAMPLES - 1, Math.floor(x)), f = x - k
  return reach[k] + (reach[k + 1] - reach[k]) * f
}

function setShape(i: number): void {
  shapeIndex = i
  const s = SHAPES[i]
  const m = measure(s.triang, s.positions)
  const tau = { re: Math.abs(m.tauHat[0]), im: m.tauHat[1] }
  if (model) { stage.scene.remove(model.group); model.dispose() }
  model = new PaperModel(s.triang, s.positions, paperInks(tau, LOOK, inksFor), { grid: 4, mode: 'table' })
  model.setLoops(loops)
  model.setPath(s.fold)
  model.pose(1)
  ends.c1.copy(model.centre); ends.r1 = model.radius
  model.pose(0)
  ends.c0.copy(model.centre); ends.r0 = model.radius
  // the framing radius along the way: the extent about the camera's target, max over a window
  const raw = Array.from({ length: SAMPLES + 1 }, (_, k) => {
    const u = k / SAMPLES
    model!.pose(u)
    targetAt(u, target)
    let r = 0
    for (const p of model!.points()) r = Math.max(r, p.distanceTo(target))
    return r
  })
  reach = raw.map((_, k) => Math.max(...raw.slice(Math.max(0, k - 2), k + 3)))
  stage.setGround(0, 1.35 * ends.r1 + 0.4)
  model.pose(unfold)
  stage.scene.add(model.group)
  syncChips()
}

// ── chrome ──────────────────────────────────────────────────────────────────

const bar = addBar()
const chips = SHAPES.map((s, i) => {
  const b = document.createElement('button')
  b.className = 'g-chip'
  b.textContent = s.label
  b.onclick = () => setShape(i)
  bar.appendChild(b)
  return b
})
function syncChips(): void { chips.forEach((c, i) => c.classList.toggle('on', i === shapeIndex)) }

bar.appendChild(Object.assign(document.createElement('div'), { className: 'g-sep' }))
const play = document.createElement('button')
play.className = 'g-play'
play.setAttribute('aria-label', 'play')
bar.appendChild(play)
bar.appendChild(Object.assign(document.createElement('span'), { className: 'g-label', textContent: 'torus' }))
const scrub = document.createElement('input')
scrub.type = 'range'
scrub.className = 'g-range'
scrub.min = '0'; scrub.max = '1'; scrub.step = '0.001'
scrub.setAttribute('aria-label', 'unfold')
bar.appendChild(scrub)
bar.appendChild(Object.assign(document.createElement('span'), { className: 'g-label', textContent: 'net' }))
bar.appendChild(Object.assign(document.createElement('div'), { className: 'g-sep' }))
const loopChip = document.createElement('button')
loopChip.className = 'g-chip'
loopChip.textContent = 'loops'
bar.appendChild(loopChip)
const syncLoops = () => loopChip.classList.toggle('on', loops)
loopChip.onclick = () => { loops = !loops; syncLoops(); model?.setLoops(loops) }
syncLoops()

let playing = FROZEN === null
function syncPlay(): void { play.textContent = playing ? '❚❚' : '▶' }
play.onclick = () => { playing = !playing; if (playing) clock = phaseFor(unfold); syncPlay() }
scrub.oninput = () => { playing = false; syncPlay(); unfold = Number(scrub.value); model?.pose(unfold) }
syncPlay()

// ── the cycle: hold the torus, unfold hinge by hinge, hold the net, fold back ───

const HOLD_T = 3, OPEN = 11, HOLD_N = 4, CLOSE = 9
const PERIOD = HOLD_T + OPEN + HOLD_N + CLOSE
function unfoldAt(c: number): number {
  const p = c % PERIOD
  if (p < HOLD_T) return 0
  if (p < HOLD_T + OPEN) return (p - HOLD_T) / OPEN
  if (p < HOLD_T + OPEN + HOLD_N) return 1
  return 1 - (p - HOLD_T - OPEN - HOLD_N) / CLOSE
}
/** Resume the cycle from the current state rather than jumping. */
function phaseFor(u: number): number {
  if (u <= 0) return 0
  if (u >= 1) return HOLD_T + OPEN
  return HOLD_T + u * OPEN
}
let clock = 0

// The camera follows the unfolding (until the viewer takes it): from the torus to the whole
// net, rising towards top-down as the last pieces land.
const narrow = window.innerWidth < 640
const EL0 = 0.5, EL1 = narrow ? 1.25 : 1.12
function driveCamera(): void {
  targetAt(unfold, target)
  stage.drive({
    radius: reachAt(unfold),
    elevation: EL0 + (EL1 - EL0) * smooth(0.45, 1.0, unfold),
    target,
    fill: narrow ? 0.9 : 0.82,
  })
}

stage.onFrame((dt) => {
  if (playing) {
    clock += dt
    unfold = unfoldAt(clock)
    scrub.value = String(unfold)
    model?.pose(unfold)
  }
  driveCamera()
})

// ── go ──────────────────────────────────────────────────────────────────────

setShape(shapeIndex)
scrub.value = String(unfold)
stage.frame(1, { azimuth: 0.7, elevation: EL0, fill: narrow ? 0.9 : 0.82 })
if (FROZEN !== null) stage.controls.autoRotate = false
stage.start()
