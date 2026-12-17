/**
 * gallery-paper-push — a folded flat torus, pushed off the plane until it is a paper torus.
 *
 * Lander's folded bases (src/core/sampling/foldedBases.ts): eight points in the plane whose
 * sixteen triangles overlap, eight of them folded over — already an exactly flat torus of
 * modulus exactly i (square, v8-7) or ρ (hexagonal, v8-3), but not embedded. Lift vertex v
 * to height t·ζ_v and correct back onto {flat} ∩ {τ = τ₀}, marching t up and fattening along
 * the fibre at each step (src/core/search/correct-fold.ts, `free: 'planar'`, `fatten: true`).
 *
 * The slider scrubs a PRECOMPUTED ladder (data/*.csv, built by ./build-ladder.mjs, a finer
 * copy of scripts/inflate-fold.mjs). Every rung was verified flat (cone deficit < 1e-11), at
 * the exact modulus (|Δτ| < 1e-11) and embedded before it was written, so every frame shown
 * is a genuine paper torus; the slider snaps to rungs, it never interpolates. The left end is
 * the first rung (t = 0.0005), which is visually the fold itself.
 *
 * The ladders run to t = 0.08, but the shape stops changing (squash flat to 3 digits) by
 * t ≈ 0.033 (square) and 0.021 (hexagonal) — past that the family is pure similarity growth —
 * so the slider is cut at t = 0.035 and 0.025.
 *
 * Each rung is drawn at one fixed AREA (view only): both conditions are scale-invariant, so
 * the family otherwise mostly grows; holding area fixed shows the change of shape.
 *
 * NOTE: this is not Lander's own §6 correction (the 9×9, `free: 'paper'`, steve-paper-push);
 * it uses more freedom and goes further. See that demo for the paper's curve.
 *
 * URL: ?shape=hexagonal, ?t=<0..1> (freeze, fraction of the ladder), ?look=dark.
 */
import * as THREE from 'three'

import { byId } from '../_gallery/eight'
import { addBar, inksFor, installHouseStyle, lookFromUrl } from '../_gallery/house'
import { ease, PaperModel, paperInks } from '../_gallery/paper'
import { makeStage } from '../_gallery/stage'
import squareCsv from './data/square.csv?raw'
import hexCsv from './data/hexagonal.csv?raw'

const LOOK = lookFromUrl()
const params = new URLSearchParams(location.search)
const FROZEN = params.has('t') ? Math.min(1, Math.max(0, Number(params.get('t')))) : null

/** rows: t, coneDeficit, clearance, tauRe, tauIm, then 24 positions */
const ladder = (csv: string, tmax: number) => csv.trim().split('\n').map((l) => {
  const v = l.split(',').map(Number)
  return { t: v[0], positions: Float64Array.from(v.slice(5, 29)) }
}).filter((r) => r.t <= tmax + 1e-9)
const SHAPES = [
  { key: 'square', label: 'square', triang: byId('v8-7'), tau: { re: 0, im: 1 }, rungs: ladder(squareCsv, 0.035) },
  { key: 'hexagonal', label: 'hexagonal', triang: byId('v8-3'), tau: { re: 0.5, im: Math.sqrt(3) / 2 }, rungs: ladder(hexCsv, 0.025) },
]

installHouseStyle(LOOK)

const stage = makeStage(LOOK)
let model: PaperModel | null = null
let shapeIndex = Math.max(0, SHAPES.findIndex((s) => s.key === params.get('shape')))
let u = FROZEN ?? 0           // fraction along the ladder

function rung(): Float64Array {
  const r = SHAPES[shapeIndex].rungs
  return r[Math.round(u * (r.length - 1))].positions
}

function setShape(i: number): void {
  shapeIndex = i
  const s = SHAPES[i]
  if (model) { stage.scene.remove(model.group); model.dispose() }
  // frame from the most inflated rung, with the fold's plane (z = 0) lying flat
  model = new PaperModel(s.triang, s.rungs[s.rungs.length - 1].positions, paperInks(s.tau, LOOK, inksFor), { grid: 4, up: new THREE.Vector3(0, 0, 1), mode: 'rest' })
  model.setPositions(rung())
  stage.scene.add(model.group)
  chips.forEach((c, k) => c.classList.toggle('on', k === i))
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
bar.appendChild(Object.assign(document.createElement('div'), { className: 'g-sep' }))
const play = document.createElement('button')
play.className = 'g-play'
play.setAttribute('aria-label', 'play')
bar.appendChild(play)
bar.appendChild(Object.assign(document.createElement('span'), { className: 'g-label', textContent: 'folded' }))
const scrub = document.createElement('input')
scrub.type = 'range'; scrub.className = 'g-range'
scrub.min = '0'; scrub.max = '1'; scrub.step = '0.001'
scrub.setAttribute('aria-label', 'lift')
bar.appendChild(scrub)
bar.appendChild(Object.assign(document.createElement('span'), { className: 'g-label', textContent: 'lifted' }))

let playing = FROZEN === null
const syncPlay = () => { play.textContent = playing ? '❚❚' : '▶' }
play.onclick = () => { playing = !playing; if (playing) clock = phaseFor(u); syncPlay() }
scrub.oninput = () => { playing = false; syncPlay(); u = Number(scrub.value); model?.setPositions(rung()) }
syncPlay()

// ── the cycle ───────────────────────────────────────────────────────────────

const HOLD_F = 2.5, UP = 6, HOLD_L = 3.5, DOWN = 5
const PERIOD = HOLD_F + UP + HOLD_L + DOWN
function uAt(c: number): number {
  const p = c % PERIOD
  if (p < HOLD_F) return 0
  if (p < HOLD_F + UP) return ease((p - HOLD_F) / UP)
  if (p < HOLD_F + UP + HOLD_L) return 1
  return 1 - ease((p - HOLD_F - UP - HOLD_L) / DOWN)
}
function phaseFor(x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return HOLD_F + UP
  return HOLD_F + (Math.acos(1 - 2 * x) / Math.PI) * UP
}
let clock = 0
// The camera eases with the lift (until the viewer takes it): looking down on the flat-folded
// sheet lying on the table, coming round to the side as it rises.
const narrow = window.innerWidth < 640
const target = new THREE.Vector3()
stage.onFrame((dt) => {
  if (playing) {
    clock += dt
    const next = uAt(clock)
    if (next !== u) { u = next; scrub.value = String(u); model?.setPositions(rung()) }
  }
  if (!model) return
  target.set(0, model.centre.y, 0)
  stage.drive({ radius: model.radius, elevation: 0.95 - 0.4 * Math.min(1, u * 1.6), target, fill: narrow ? 0.9 : 0.8 })
})

// ── go ──────────────────────────────────────────────────────────────────────

setShape(shapeIndex)
scrub.value = String(u)
stage.setGround(0, 1.8)
stage.frame(1.05, { azimuth: 0.6, elevation: 0.95, fill: narrow ? 0.9 : 0.8 })
if (FROZEN !== null) stage.controls.autoRotate = false
stage.start()
