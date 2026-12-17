/**
 * gallery-flat-moduli — the paper tori we have found, as points of moduli space.
 *
 * Every flat torus is ℂ/Λ, determined up to similarity by its reduced modulus τ̂ in the
 * fundamental domain F = { |Re τ| ≤ ½, |τ| ≥ 1 }. Each dot is one exactly flat, embedded
 * eight-vertex polyhedral torus, placed at its own τ̂ (re-measured from its 24 coordinates
 * when the data was packed, see build-data.mjs). Click or drag on the domain to pick the
 * nearest one; it appears folded, in card printed with its lattice.
 *
 * Colour is the house `inksFor(τ̂)`: it depends on |Re τ̂| and Im τ̂ only, so it is a function
 * on moduli space — the two walls Re τ̂ = ±½ get the same colour, and so do τ and −τ̄ on
 * the arc. A torus on a wall or on the arc is drawn at BOTH of its representatives.
 *
 * The vertical axis is linear up to Im τ̂ = 2 and logarithmic above (the tallest rectangular
 * tori reach Im τ̂ ≈ 54); the break is marked.
 *
 * Successor to the archived 2026/curated-moduli (which showed the wall collections alone,
 * coloured by triangulation): same wall data plus the interior tori of torus-moduli.
 *
 * URL: ?i=<index> (open on that torus), ?look=dark.
 */
import { byId } from '../_gallery/eight'
import { inksFor, installHouseStyle, lookFromUrl, palette, swatchFor } from '../_gallery/house'
import { PaperModel, paperInks } from '../_gallery/paper'
import { makeStage } from '../_gallery/stage'
import toriJson from './data/tori.json'
import toriBinUrl from './data/tori.bin?url'

interface Torus { type: number; re: number; im: number; star?: string }
const TORI = toriJson as Torus[]

const LOOK = lookFromUrl()
const P = palette(LOOK)
const params = new URLSearchParams(location.search)

installHouseStyle(LOOK)

const stage = makeStage(LOOK)
const narrow = window.innerWidth < 640

// ── the vertical warp: linear to 2, logarithmic above ───────────────────────

const BREAK = 2
const LOGK = 0.55
const warp = (im: number) => (im <= BREAK ? im : BREAK + LOGK * Math.log(im / BREAK))
const Y_LO = 0.8, Y_HI = warp(60)

// ── the pad ──────────────────────────────────────────────────────────────────

const css = document.createElement('style')
css.textContent = `
  .fm-pad { position: fixed; left: 28px; bottom: 28px; border-radius: 14px; padding: 10px 10px 8px; box-sizing: border-box; }
  .fm-pad canvas { display: block; touch-action: none; cursor: crosshair; }
  .fm-read { margin: 6px 4px 0; font: italic 16px/1.3 'EB Garamond', Georgia, serif; color: ${P.ink}; white-space: nowrap; }
  .fm-read span { font: 400 11.5px/1 'IBM Plex Sans', sans-serif; font-style: normal; color: ${P.secondary}; margin-left: 6px; }
  @media (max-width: 640px) { .fm-pad { left: 12px; bottom: 12px; padding: 6px 6px 4px; } .fm-read { font-size: 14px; } }
`
document.head.appendChild(css)

const W = narrow ? 128 : 210
const H = narrow ? 300 : Math.min(520, window.innerHeight - 230)
const card = document.createElement('div')
card.className = 'fm-pad g-card'
const canvas = document.createElement('canvas')
const dpr = Math.min(2, window.devicePixelRatio || 1)
canvas.width = W * dpr; canvas.height = H * dpr
canvas.style.width = `${W}px`; canvas.style.height = `${H}px`
const read = document.createElement('div')
read.className = 'fm-read'
card.append(canvas, read)
document.body.appendChild(card)
const ctx = canvas.getContext('2d')!
ctx.scale(dpr, dpr)

const PADX = 14, PADT = 8, PADB = 16
const X_LO = -0.5, X_HI = 0.5
const toPx = (re: number, im: number): [number, number] => [
  PADX + ((re - X_LO) / (X_HI - X_LO)) * (W - 2 * PADX),
  PADT + (1 - (warp(im) - Y_LO) / (Y_HI - Y_LO)) * (H - PADT - PADB),
]

/** All drawn representatives: a wall torus on both walls, an arc torus at τ and −τ̄. */
interface Rep { i: number; x: number; y: number }
let reps: Rep[] = []
function buildReps(): void {
  reps = []
  TORI.forEach((t, i) => {
    const res = new Set([t.re])
    if (Math.abs(Math.abs(t.re) - 0.5) < 1e-6) { res.add(0.5); res.add(-0.5) }
    if (Math.abs(t.re * t.re + t.im * t.im - 1) < 1e-6) res.add(-t.re)
    for (const re of res) { const [x, y] = toPx(re, t.im); reps.push({ i, x, y }) }
  })
}
buildReps()

function drawPad(sel: number): void {
  ctx.clearRect(0, 0, W, H)
  // the domain, painted with each point's own swatch (opaque, offscreen, then laid down lightly)
  const off = document.createElement('canvas')
  off.width = W * dpr; off.height = H * dpr
  const octx = off.getContext('2d')!
  octx.scale(dpr, dpr)
  const step = 0.025
  for (let re = -0.5; re < 0.5 - 1e-9; re += step) {
    for (let y = Y_LO; y < Y_HI; y += 0.025) {
      const im = y <= BREAK ? y : BREAK * Math.exp((y - BREAK) / LOGK)
      const im2 = y + 0.025 <= BREAK ? y + 0.025 : BREAK * Math.exp((y + 0.025 - BREAK) / LOGK)
      const mid = (im + im2) / 2, rm = re + step / 2
      if (rm * rm + mid * mid < 1) continue
      const [x0, y0] = toPx(re, im2), [x1, y1] = toPx(re + step, im)
      octx.fillStyle = swatchFor({ re: rm, im: mid }, LOOK)
      octx.fillRect(x0, y0, x1 - x0 + 0.6, y1 - y0 + 0.6)
    }
  }
  ctx.globalAlpha = 0.5
  ctx.drawImage(off, 0, 0, W, H)
  ctx.globalAlpha = 1
  // clear under the arc, then draw the boundary
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  for (let k = 0; k <= 60; k++) {
    const th = Math.PI / 3 + (k / 60) * (Math.PI / 3)
    const [x, y] = toPx(Math.cos(th), Math.sin(th))
    if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y)
  }
  ctx.lineTo(...toPx(-0.5, 0.5)); ctx.lineTo(...toPx(0.5, 0.5)); ctx.closePath(); ctx.fill()
  ctx.restore()
  ctx.strokeStyle = P.secondary
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(...toPx(-0.5, 60)); ctx.lineTo(...toPx(-0.5, Math.sqrt(3) / 2))
  for (let k = 0; k <= 60; k++) { const th = (2 * Math.PI) / 3 - (k / 60) * (Math.PI / 3); ctx.lineTo(...toPx(Math.cos(th), Math.sin(th))) }
  ctx.lineTo(...toPx(0.5, 60))
  ctx.stroke()
  // the break in the axis, and a few heights
  const [, yb] = toPx(0, BREAK)
  ctx.setLineDash([2, 3]); ctx.strokeStyle = P.border
  ctx.beginPath(); ctx.moveTo(PADX, yb); ctx.lineTo(W - PADX, yb); ctx.stroke(); ctx.setLineDash([])
  ctx.fillStyle = P.secondary
  ctx.font = "10px 'IBM Plex Sans', sans-serif"
  ctx.textAlign = 'right'
  for (const v of [1, 2, 5, 20, 50]) { const [, y] = toPx(0, v); ctx.fillText(String(v), PADX - 3, y + 3) }
  ctx.textAlign = 'left'
  // the dots
  const r = narrow ? 2.2 : 2.8
  for (const p of reps) {
    if (p.i === sel) continue
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 2 * Math.PI)
    ctx.fillStyle = inksFor({ re: TORI[p.i].re, im: TORI[p.i].im }, LOOK).a
    ctx.fill()
    ctx.lineWidth = 0.6; ctx.strokeStyle = P.bg; ctx.stroke()
  }
  // the two stars, labelled
  ctx.font = "italic 14px 'EB Garamond', Georgia, serif"
  ctx.fillStyle = P.ink
  const [xi, yi] = toPx(0, 1)
  ctx.fillText('i', xi + 5, yi + 13)
  const [xr, yr] = toPx(0.5, Math.sqrt(3) / 2)
  ctx.fillText('ρ', xr - 11, yr + 12)
  // the hover
  for (const p of reps) {
    if (p.i !== hover || p.i === sel) continue
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 2.4, 0, 2 * Math.PI)
    ctx.lineWidth = 1.2; ctx.strokeStyle = P.secondary; ctx.stroke()
  }
  // the selection
  for (const p of reps) {
    if (p.i !== sel) continue
    ctx.beginPath(); ctx.arc(p.x, p.y, r + 2.6, 0, 2 * Math.PI)
    ctx.fillStyle = inksFor({ re: TORI[p.i].re, im: TORI[p.i].im }, LOOK).a
    ctx.fill()
    ctx.lineWidth = 2; ctx.strokeStyle = P.ink; ctx.stroke()
  }
}

// ── the torus ────────────────────────────────────────────────────────────────

let positions: Float64Array | null = null
let model: PaperModel | null = null
let selected = Math.max(0, Math.min(TORI.length - 1, Number(params.get('i') ?? TORI.findIndex((t) => t.star === 'square'))))

function fmt(t: Torus): string {
  const re = Math.abs(t.re) < 5e-7 ? 0 : t.re
  const im = t.im >= 10 ? t.im.toFixed(1) : t.im.toFixed(3)
  if (t.star === 'square') return 'τ̂ = i'
  if (t.star === 'hexagonal') return 'τ̂ = ρ'
  return re === 0 ? `τ̂ = ${im}i` : `τ̂ = ${re < 0 ? '−' : ''}${Math.abs(re).toFixed(3)} + ${im}i`
}

function show(i: number): void {
  selected = i
  drawPad(i)
  const t = TORI[i]
  read.innerHTML = `${fmt(t)}<span>v8-${t.type}</span>`
  if (!positions) return
  const p = positions.subarray(24 * i, 24 * i + 24)
  if (model) { stage.scene.remove(model.group); model.dispose() }
  model = new PaperModel(byId(`v8-${t.type}`), p, paperInks({ re: Math.abs(t.re), im: t.im }, LOOK, inksFor), { grid: 4, mode: 'centre' })
  stage.scene.add(model.group)
  stage.setGround(model.groundY, 1.7)
  pop = 0
}

// a short settle when a new torus arrives, so a pick registers
let pop = 1
stage.onFrame((dt) => {
  if (!model || pop >= 1) return
  pop = Math.min(1, pop + dt / 0.35)
  const k = 1 - (1 - pop) ** 3
  model.group.scale.setScalar(0.9 + 0.1 * k)
  model.group.rotation.y = -0.35 * (1 - k)
})

// pointer: pick the nearest dot (in screen space); hovering shows which one a click would take
let pending: number | null = null
let hover = -1
function nearest(ev: PointerEvent): number {
  const b = canvas.getBoundingClientRect()
  const x = ev.clientX - b.left, y = ev.clientY - b.top
  let best = -1, bd = Infinity
  for (const p of reps) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p.i } }
  return bd < 40 * 40 ? best : -1
}
function pick(ev: PointerEvent): void {
  const best = nearest(ev)
  if (best >= 0 && best !== selected) {
    if (pending === null) requestAnimationFrame(() => { if (pending !== null) show(pending); pending = null })
    pending = best
  }
}
let dragging = false
canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); pick(e) })
canvas.addEventListener('pointermove', (e) => {
  if (dragging) { pick(e); return }
  const h = nearest(e)
  if (h !== hover) { hover = h; drawPad(selected) }
})
canvas.addEventListener('pointerleave', () => { if (hover >= 0) { hover = -1; drawPad(selected) } })
canvas.addEventListener('pointerup', () => { dragging = false })

// ── go ──────────────────────────────────────────────────────────────────────

drawPad(selected)
read.innerHTML = fmt(TORI[selected])
document.fonts?.ready.then(() => drawPad(selected))
fetch(toriBinUrl).then((r) => r.arrayBuffer()).then((buf) => {
  positions = new Float64Array(buf)
  show(selected)
})
// frame large, centred in the space beside the pad (desktop) or above it (phone)
stage.frame(1, { azimuth: 0.7, elevation: 0.5, fill: narrow ? 0.82 : 0.9 })
if (!narrow) stage.setShift(Math.min(130, (W + 40) / 2), 0)
else stage.setShift(0, -Math.min(150, window.innerHeight * 0.17))
stage.start()
