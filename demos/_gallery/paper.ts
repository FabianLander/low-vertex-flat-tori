/**
 * paper — an 8-vertex paper torus as a card model, for the gallery demos.
 *
 * `PaperModel` takes a triangulation and its 24 vertex coordinates (a verified flat embedded
 * torus, or Lander's fold) and builds:
 *
 *   • the card itself: sixteen flat triangles, two-sided — coloured card outside, a lighter
 *     tint of it inside — with paper fibre, a little translucency (light from behind glows
 *     through), and a crisp scored crease along every edge.
 *   • a printed lattice grid. Each triangle carries its corners in the DEVELOPED NET,
 *     expressed in a basis (w₁, w₂) of the lattice Λ, and the grid is drawn by the shader as
 *     the lines u ∈ ¼ℤ, v ∈ ¼ℤ of those coordinates — a function on ℝ²/Λ, continuous across
 *     every crease and every cut. A printed line stays straight through the folds because
 *     the torus is flat; nothing is drawn to make that happen.
 *   • the two generator loops as closed geodesics, printed in ink: the straight segments
 *     O → O + w₁ and O → O + w₂ of the developed plane, for a reduced basis (w₁, w₂) of Λ and
 *     O inside the root triangle of the developing map. In lattice coordinates they are the
 *     lines v = v_O and u = u_O, so they too are printed on ℝ²/Λ (on both faces of the card).
 *   • unfolding (mode 'table'): the torus rests on one of its own convex-hull faces; cut along
 *     the edges a shallow spanning tree cuts (see ./unfold.ts), and open its hinges one after
 *     another, outward from that face, each from its folded dihedral angle to flat. Every
 *     stage moves each triangle rigidly — the paper never stretches — though pieces may pass
 *     through one another while they swing (it is a picture of the hinges, not a
 *     collision-free unfolding). The flat end state is a non-overlapping net.
 *
 * Placement modes (view only — every placement is a similarity of the given coordinates):
 *   'centre' — thinnest axis up, centred, radius 1; `groundY` is its lowest point.
 *   'rest'   — `up` (default: thinnest axis) up, resting on y = 0, centred in x, z.
 *   'table'  — the root hull face lying on y = 0, outside face down; scaled so the folded
 *              torus has radius 1.
 *
 * Y is up.
 */
import * as THREE from 'three'

import type { Triangulation } from '@core/topology/triangulation.ts'
import { developNet } from '@core/moduli/develop.ts'
import { modulus } from '@core/moduli/modulus.ts'
import { chooseUnfoldTree } from './unfold'

type V2 = [number, number]

// ── colour: OKLCH → THREE.Color (linear) ─────────────────────────────────────

export function oklch(L: number, C: number, h: number): THREE.Color {
  const hr = (h * Math.PI) / 180
  const a = C * Math.cos(hr), b = C * Math.sin(hr)
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b
  const s_ = L - 0.0894841775 * a - 1.291485548 * b
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  const c = (x: number) => Math.min(1, Math.max(0, x))
  return new THREE.Color().setRGB(c(r), c(g), c(bl), THREE.LinearSRGBColorSpace)
}

/** Parse the house module's `oklch(L C h)` strings. */
export function inkColor(css: string): THREE.Color {
  const m = css.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/)
  if (!m) return new THREE.Color(css)
  return oklch(Number(m[1]), Number(m[2]), Number(m[3]))
}

// ── the lattice ──────────────────────────────────────────────────────────────

/** Lagrange–Gauss reduction: a shortest basis of the lattice ⟨a, b⟩, positively oriented. */
export function reduceBasis(a: V2, b: V2): [V2, V2] {
  let u: V2 = [a[0], a[1]], v: V2 = [b[0], b[1]]
  const n = (x: V2) => x[0] * x[0] + x[1] * x[1]
  for (let k = 0; k < 64; k++) {
    if (n(v) < n(u)) [u, v] = [v, u]
    const mu = Math.round((u[0] * v[0] + u[1] * v[1]) / n(u))
    if (mu === 0) break
    v = [v[0] - mu * u[0], v[1] - mu * u[1]]
  }
  if (u[0] * v[1] - u[1] * v[0] < 0) v = [-v[0], -v[1]]
  return [u, v]
}

// ── the paper stock: one shared, tileable fibre texture ─────────────────────

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let FIBRE: THREE.CanvasTexture | null = null

/**
 * Card stock: near-white with a soft cloudy formation, fine grain and short fibres, tileable.
 * It is sampled in developed-plane coordinates (true lengths), so fibres are never sheared;
 * it is texture only — nothing mathematical is printed in it.
 */
function fibreTexture(): THREE.CanvasTexture {
  if (FIBRE) return FIBRE
  const N = 1024
  const rand = mulberry(7)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = N
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'rgb(246,246,246)'
  ctx.fillRect(0, 0, N, N)
  const wrap = (draw: (ox: number, oy: number) => void) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) draw(ox, oy) }
  // formation: soft blotches
  for (let k = 0; k < 260; k++) {
    const x = rand() * N, y = rand() * N, r = 20 + 70 * rand()
    const dark = rand() < 0.5
    wrap((ox, oy) => {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
      g.addColorStop(0, dark ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.06)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r)
    })
  }
  // grain
  const img = ctx.getImageData(0, 0, N, N)
  for (let i = 0; i < img.data.length; i += 4) {
    const d = (rand() - 0.5) * 7
    img.data[i] += d; img.data[i + 1] += d; img.data[i + 2] += d
  }
  ctx.putImageData(img, 0, 0)
  // fibres
  ctx.lineCap = 'round'
  for (let k = 0; k < 7000; k++) {
    const cx = rand() * N, cy = rand() * N
    const ang = rand() * Math.PI * 2, bend = (rand() - 0.5) * 1.2
    const L = 6 + 26 * rand() * rand()
    const dark = rand() < 0.5
    ctx.strokeStyle = dark ? `rgba(70,64,56,${0.04 + 0.06 * rand()})` : `rgba(255,255,255,${0.2 + 0.3 * rand()})`
    ctx.lineWidth = 0.6 + 1.0 * rand()
    wrap((ox, oy) => {
      ctx.beginPath()
      for (let q = 0; q <= 4; q++) {
        const u = (q / 4 - 0.5) * L, a = ang + bend * (q / 4 - 0.5)
        const X = cx + ox + u * Math.cos(a), Y = cy + oy + u * Math.sin(a)
        if (q) ctx.lineTo(X, Y); else ctx.moveTo(X, Y)
      }
      ctx.stroke()
    })
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  FIBRE = tex
  return tex
}

// ── the card material ─────────────────────────────────────────────────────────

interface CardUniforms {
  uGrid: { value: number }
  uGridInk: { value: number }
  uCrease: { value: THREE.Color }
  uTransl: { value: number }
  uLoopO: { value: THREE.Vector2 }
  uLoopW: { value: number }
  uLoopOn: { value: number }
  uLoop1: { value: THREE.Color }
  uLoop2: { value: THREE.Color }
}

function cardMaterial(color: THREE.Color, side: THREE.Side, U: CardUniforms): THREE.MeshPhysicalMaterial {
  const fibre = fibreTexture()
  const mat = new THREE.MeshPhysicalMaterial({
    color, side, roughness: 0.86, metalness: 0,
    sheen: 0.35, sheenRoughness: 0.85, sheenColor: new THREE.Color(0xffffff),
    map: fibre, bumpMap: fibre, bumpScale: 0.35,
    shadowSide: THREE.DoubleSide,
  })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 bary;\nattribute vec2 lat;\nvarying vec3 vBary;\nvarying vec2 vLat;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvBary = bary;\nvLat = lat;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBary;
varying vec2 vLat;
uniform float uGrid, uGridInk, uTransl, uLoopW, uLoopOn;
uniform vec3 uCrease, uLoop1, uLoop2;
uniform vec2 uLoopO;
float lineAA(float d, float halfWidthPx) { return 1.0 - smoothstep(halfWidthPx - 0.6, halfWidthPx + 0.6, d); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  // printed lattice grid: u, v in (1/uGrid)Z
  vec2 g = vLat * uGrid;
  vec2 dg = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-6));
  float grid = max(lineAA(dg.x, 0.55), lineAA(dg.y, 0.55));
  diffuseColor.rgb *= 1.0 - uGridInk * grid;
  // the two generator loops, printed: v = v_O (along w1) and u = u_O (along w2)
  vec2 dl = abs(fract(vLat - uLoopO + 0.5) - 0.5);
  vec2 fl = max(fwidth(vLat), vec2(1e-6));
  float l1 = 1.0 - smoothstep(uLoopW - fl.y, uLoopW + fl.y, dl.y);
  float l2 = 1.0 - smoothstep(uLoopW - fl.x, uLoopW + fl.x, dl.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, uLoop1, l1 * uLoopOn);
  diffuseColor.rgb = mix(diffuseColor.rgb, uLoop2, l2 * uLoopOn);
  // creases: a dark hairline at every edge, and a slight shading break beside it
  vec3 eb = vBary / max(fwidth(vBary), vec3(1e-6));
  float m = min(min(eb.x, eb.y), eb.z);
  diffuseColor.rgb *= mix(0.82, 1.0, smoothstep(0.0, 9.0, m));
  diffuseColor.rgb = mix(diffuseColor.rgb, uCrease, 0.7 * lineAA(m, 0.7));
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  // translucency: light arriving at the far face glows through the card
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    float back = max(dot(-normal, directionalLights[i].direction), 0.0);
    reflectedLight.directDiffuse += uTransl * back * directionalLights[i].color * diffuseColor.rgb;
  }
#endif`)
  }
  mat.customProgramCacheKey = () => 'paper-card-v2'
  return mat
}

// ── small linear algebra ─────────────────────────────────────────────────────

/** The unit eigenvector of the smallest eigenvalue of a symmetric 3×3 (Jacobi). */
function smallestAxis(m: number[][]): THREE.Vector3 {
  const a = m.map((r) => r.slice())
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-15) continue
      const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p])
      const c = Math.cos(th), s = Math.sin(th)
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q]
        a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k]
        a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q]
        v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq
      }
    }
  }
  let best = 0
  for (let i = 1; i < 3; i++) if (a[i][i] < a[best][best]) best = i
  return new THREE.Vector3(v[0][best], v[1][best], v[2][best]).normalize()
}

export const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x))

// ── the model ────────────────────────────────────────────────────────────────

export interface PaperInks { front: THREE.Color; back: THREE.Color; crease: THREE.Color; loops: [THREE.Color, THREE.Color] }
export type Placement = 'centre' | 'rest' | 'table'
/** A precomputed one-piece folding motion: sheet corners per torus triangle, and frames of sheet-vertex positions (flat xyz). */
export interface FoldPath { disk: number[][]; frames: number[][] }

interface Hinge { t: number; parent: number; a: number; b: number; phi0: number; depth: number }

export class PaperModel {
  readonly group = new THREE.Group()
  readonly triang: Triangulation
  readonly mode: Placement
  /** Reduced lattice basis in developed-plane coordinates. */
  w1: V2 = [1, 0]
  w2: V2 = [0, 1]
  /** Height of the table under the model (after placement). */
  groundY = 0
  /** Centre and radius of the current pose (about the corner centroid). */
  readonly centre = new THREE.Vector3()
  radius = 1

  private readonly F: number
  private folded: THREE.Vector3[]
  private hinges: Hinge[] = []
  private root = 0
  private readonly qUp: THREE.Quaternion
  private scale = 1
  private readonly tableShift = new THREE.Vector3()
  private refArea = 1

  private readonly geo = new THREE.BufferGeometry()
  private readonly frontMat: THREE.MeshPhysicalMaterial
  private readonly backMat: THREE.MeshPhysicalMaterial
  private readonly U: CardUniforms
  private readonly corners: THREE.Vector3[][]

  constructor(triang: Triangulation, positions: ArrayLike<number>, inks: PaperInks, opts: { grid?: number; up?: THREE.Vector3; mode?: Placement } = {}) {
    this.triang = triang
    this.mode = opts.mode ?? 'centre'
    this.F = triang.triangles.length
    const V = triang.vertexCount
    this.folded = Array.from({ length: V }, (_, v) => new THREE.Vector3(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]))
    this.refArea = areaOf(triang, positions)
    this.corners = Array.from({ length: this.F }, () => [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()])

    this.U = {
      uGrid: { value: opts.grid ?? 4 },
      uGridInk: { value: 0.38 },
      uCrease: { value: inks.crease.clone() },
      uTransl: { value: 0.28 },
      uLoopO: { value: new THREE.Vector2() },
      uLoopW: { value: 0.007 },
      uLoopOn: { value: 0 },
      uLoop1: { value: inks.loops[0].clone() },
      uLoop2: { value: inks.loops[1].clone() },
    }

    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.F * 9), 3))
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.F * 9), 3))
    this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.F * 6), 2))
    this.geo.setAttribute('lat', new THREE.BufferAttribute(new Float32Array(this.F * 6), 2))
    const bary = new Float32Array(this.F * 9)
    for (let t = 0; t < this.F; t++) for (let L = 0; L < 3; L++) bary[9 * t + 3 * L + L] = 1
    this.geo.setAttribute('bary', new THREE.BufferAttribute(bary, 3))
    this.develop(positions)

    // orientation and scale
    if (this.mode === 'table') {
      const tree = chooseUnfoldTree(triang, positions)
      this.root = tree.root
      for (const e of tree.edges) this.hinges.push({ ...e, phi0: this.dihedral(e.parent, e.t, e.a, e.b) })
      this.hinges.sort((x, y) => x.depth - y.depth)
      const [a, b, c] = triang.triangles[this.root].map((v) => this.folded[v])
      const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize().multiplyScalar(this.outwardSign())
      this.qUp = new THREE.Quaternion().setFromUnitVectors(n, new THREE.Vector3(0, -1, 0))
      const raw = this.hingedCorners(null)
      const cen = centroidOf(raw)
      this.scale = 1 / radiusOf(raw, cen)
      const p = a.clone().applyQuaternion(this.qUp)
      const cq = cen.clone().applyQuaternion(this.qUp)
      this.tableShift.set(-cq.x, -p.y, -cq.z)
    } else {
      this.qUp = new THREE.Quaternion().setFromUnitVectors((opts.up ?? this.thinAxis()).clone().normalize(), new THREE.Vector3(0, 1, 0))
      const raw = this.hingedCorners(null)
      this.scale = 1 / radiusOf(raw, centroidOf(raw))
    }

    const outSide = this.outwardSign() > 0 ? THREE.FrontSide : THREE.BackSide
    const inSide = this.outwardSign() > 0 ? THREE.BackSide : THREE.FrontSide
    this.frontMat = cardMaterial(inks.front, outSide, this.U)
    this.backMat = cardMaterial(inks.back, inSide, this.U)
    // where two layers of a flat fold coincide (along a shared fold line), the outside wins
    this.backMat.polygonOffset = true
    this.backMat.polygonOffsetFactor = 1
    this.backMat.polygonOffsetUnits = 2
    const front = new THREE.Mesh(this.geo, this.frontMat)
    const back = new THREE.Mesh(this.geo, this.backMat)
    for (const mesh of [front, back]) { mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh) }
    this.pose(0)
  }

  setGrid(grid: number): void { this.U.uGrid.value = grid }

  setInks(inks: PaperInks): void {
    this.frontMat.color.copy(inks.front)
    this.backMat.color.copy(inks.back)
    this.U.uCrease.value.copy(inks.crease)
    this.U.uLoop1.value.copy(inks.loops[0])
    this.U.uLoop2.value.copy(inks.loops[1])
  }

  setLoops(on: boolean): void { this.U.uLoopOn.value = on ? 1 : 0 }

  /** The current corners, flattened (world units). */
  points(): THREE.Vector3[] { return this.corners.flat() }

  /** Number of hinges (mode 'table'). */
  get hingeCount(): number { return this.hinges.length }

  /**
   * Pose the model. In mode 'table', s ∈ [0, 1] opens the hinges one after another, outward
   * from the root (0 torus, 1 net), each eased; `overlap` is how many hinges move at once.
   */
  pose(s: number, overlap = 1.8): void {
    if (this.path && this.mode === 'table') { this.place(this.pathCorners(s)); this.writeGeometry(); return }
    let open: number[] | null = null
    if (this.mode === 'table' && s > 0) {
      const N = this.hinges.length
      const W = Math.min(1, overlap / (N - 1 + overlap))     // each hinge's share of s
      const step = N > 1 ? (1 - W) / (N - 1) : 0
      open = this.hinges.map((_, k) => ease((s - k * step) / W))
    }
    this.place(this.hingedCorners(open))
    this.writeGeometry()
  }

  /**
   * Swap in another configuration of the same triangulation (a neighbouring torus of a
   * family), keeping orientation and scale: the new positions are rescaled to the reference
   * AREA (view only — flatness and τ are scale-invariant, so this divides out pure growth and
   * shows the change of shape). Texture coordinates are recomputed from the new net.
   */
  setPositions(positions: ArrayLike<number>): void {
    const k = Math.sqrt(this.refArea / areaOf(this.triang, positions))
    this.folded = this.folded.map((_, v) => new THREE.Vector3(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]).multiplyScalar(k))
    this.develop(positions)
    this.pose(0)
  }

  dispose(): void {
    this.geo.dispose(); this.frontMat.dispose(); this.backMat.dispose()
  }

  /**
   * A one-piece folding motion (mode 'table'): the torus cut along two edge loops into a
   * single sheet, every edge length fixed in every frame, all creases moving together
   * (computed offline, see data/fold-*.json). `disk[t]` are the sheet's corners of torus
   * triangle t; frame 0 is the folded torus, the last frame the flat net. pose(s) then plays
   * it, re-anchored each frame so the triangle on the table stays put.
   */
  setPath(path: FoldPath | null): void { this.path = path; this.pose(0) }
  private path: FoldPath | null = null

  private pathCorners(s: number): THREE.Vector3[][] {
    const { disk, frames } = this.path!
    const N = frames.length
    const x = Math.min(N - 1, Math.max(0, s * (N - 1)))
    const k = Math.min(N - 2, Math.floor(x)), f = x - k
    const A = frames[k], B = frames[k + 1]
    const vert = (i: number) => new THREE.Vector3(
      A[3 * i] + f * (B[3 * i] - A[3 * i]), A[3 * i + 1] + f * (B[3 * i + 1] - A[3 * i + 1]), A[3 * i + 2] + f * (B[3 * i + 2] - A[3 * i + 2]))
    const raw = disk.map((tri) => tri.map(vert))
    // rigidly move the frame so the root triangle sits where it does on the folded torus
    const frameOf = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
      const ex = new THREE.Vector3().subVectors(b, a).normalize()
      const ez = new THREE.Vector3().crossVectors(ex, new THREE.Vector3().subVectors(c, a)).normalize()
      const ey = new THREE.Vector3().crossVectors(ez, ex)
      return new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(a)
    }
    const r = this.triang.triangles[this.root].map((v) => this.folded[v])
    const target = frameOf(r[0], r[1], r[2])
    const cur = frameOf(raw[this.root][0], raw[this.root][1], raw[this.root][2])
    const M = target.multiply(cur.invert())
    for (const tri of raw) for (const p of tri) p.applyMatrix4(M)
    return raw
  }

  // ── internals ──

  /** Lattice coordinates (for the print) and plane coordinates (for the fibre) from the developed net. */
  private develop(positions: ArrayLike<number>): void {
    const net = developNet(this.triang, positions)
    const m = modulus(this.triang, positions)
    ;[this.w1, this.w2] = reduceBasis(m.v1, m.v2)
    const det = this.w1[0] * this.w2[1] - this.w1[1] * this.w2[0]
    const toCell = (p: V2): V2 => [(p[0] * this.w2[1] - p[1] * this.w2[0]) / det, (this.w1[0] * p[1] - this.w1[1] * p[0]) / det]
    const cell = Math.sqrt(Math.abs(det))
    const lat = this.geo.getAttribute('lat') as THREE.BufferAttribute
    const uv = this.geo.getAttribute('uv') as THREE.BufferAttribute
    for (let t = 0; t < this.F; t++) for (let L = 0; L < 3; L++) {
      const p = net.corners[t][L], c = toCell(p)
      lat.setXY(3 * t + L, c[0], c[1])
      uv.setXY(3 * t + L, (1.6 * p[0]) / cell, (1.6 * p[1]) / cell)
    }
    lat.needsUpdate = true
    uv.needsUpdate = true
    // loop basepoint: just off the centroid of the developing map's root triangle
    const rc = net.corners[net.steps[0].t]
    const O: V2 = [(rc[0][0] + rc[1][0] + rc[2][0]) / 3 + 1e-3, (rc[0][1] + rc[1][1] + rc[2][1]) / 3 + 7e-4]
    const o = toCell(O)
    this.U.uLoopO.value.set(o[0], o[1])
  }

  private outwardSign(): number {
    let six = 0
    for (const [a, b, c] of this.triang.triangles) six += this.folded[a].dot(new THREE.Vector3().crossVectors(this.folded[b], this.folded[c]))
    return six >= 0 ? 1 : -1
  }

  /** Signed folded dihedral of a hinge, measured from flat. */
  private dihedral(parent: number, t: number, a: number, b: number): number {
    const third = (s: number) => this.triang.triangles[s].find((v) => v !== a && v !== b)!
    const A = this.folded[a], B = this.folded[b]
    const u = new THREE.Vector3().subVectors(B, A).normalize()
    const perp = (P: THREE.Vector3) => { const w = new THREE.Vector3().subVectors(P, A); return w.addScaledVector(u, -w.dot(u)).normalize() }
    const f = perp(this.folded[third(parent)]).negate()     // where the child would lie, flat
    const c = perp(this.folded[third(t)])
    return Math.atan2(new THREE.Vector3().crossVectors(f, c).dot(u), f.dot(c))
  }

  /** Per-triangle corners with each hinge opened by its fraction (null: all folded). */
  private hingedCorners(open: number[] | null): THREE.Vector3[][] {
    if (!open) return this.triang.triangles.map((tri) => tri.map((v) => this.folded[v].clone()))
    const M: THREE.Matrix4[] = new Array(this.F)
    M[this.root] = new THREE.Matrix4()
    const R = new THREE.Matrix4(), T1 = new THREE.Matrix4(), T2 = new THREE.Matrix4()
    this.hinges.forEach((h, k) => {
      const A = this.folded[h.a], B = this.folded[h.b]
      const u = new THREE.Vector3().subVectors(B, A).normalize()
      R.makeRotationAxis(u, -open[k] * h.phi0)
      T1.makeTranslation(-A.x, -A.y, -A.z)
      T2.makeTranslation(A.x, A.y, A.z)
      M[h.t] = new THREE.Matrix4().multiplyMatrices(M[h.parent], T2).multiply(R).multiply(T1)
    })
    return this.triang.triangles.map((tri, t) => tri.map((v) => this.folded[v].clone().applyMatrix4(M[t])))
  }

  private place(raw: THREE.Vector3[][]): void {
    const k = this.scale
    for (let t = 0; t < this.F; t++) for (let L = 0; L < 3; L++) this.corners[t][L].copy(raw[t][L]).applyQuaternion(this.qUp)
    const all = this.corners.flat()
    const c = centroidOf(this.corners)
    if (this.mode === 'table') {
      for (const p of all) p.add(this.tableShift).multiplyScalar(k)
      this.groundY = 0
    } else {
      let minY = Infinity
      for (const p of all) { p.sub(c).multiplyScalar(k); minY = Math.min(minY, p.y) }
      if (this.mode === 'rest') { for (const p of all) p.y -= minY; this.groundY = 0 } else this.groundY = minY
    }
    this.centre.copy(centroidOf(this.corners))
    this.radius = radiusOf(this.corners, this.centre)
  }

  private thinAxis(): THREE.Vector3 {
    const P = this.folded
    const c = new THREE.Vector3()
    for (const p of P) c.add(p)
    c.multiplyScalar(1 / P.length)
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    for (const [a, b, d] of this.triang.triangles) {
      for (const p of [P[a], P[b], P[d], new THREE.Vector3().add(P[a]).add(P[b]).add(P[d]).multiplyScalar(1 / 3)]) {
        const x = [p.x - c.x, p.y - c.y, p.z - c.z]
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += x[i] * x[j]
      }
    }
    return smallestAxis(m)
  }

  private writeGeometry(): void {
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute
    const nor = this.geo.getAttribute('normal') as THREE.BufferAttribute
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3()
    for (let t = 0; t < this.F; t++) {
      const [a, b, c] = this.corners[t]
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize()
      for (let L = 0; L < 3; L++) {
        const p = this.corners[t][L]
        pos.setXYZ(3 * t + L, p.x, p.y, p.z)
        nor.setXYZ(3 * t + L, n.x, n.y, n.z)
      }
    }
    pos.needsUpdate = true
    nor.needsUpdate = true
    this.geo.computeBoundingSphere()
  }
}

function areaOf(triang: Triangulation, p: ArrayLike<number>): number {
  let A = 0
  const v = (i: number) => new THREE.Vector3(p[3 * i], p[3 * i + 1], p[3 * i + 2])
  for (const [a, b, c] of triang.triangles) A += new THREE.Vector3().crossVectors(v(b).sub(v(a)), v(c).sub(v(a))).length() / 2
  return A
}

function centroidOf(tris: THREE.Vector3[][]): THREE.Vector3 {
  const c = new THREE.Vector3()
  let n = 0
  for (const tri of tris) for (const p of tri) { c.add(p); n++ }
  return c.multiplyScalar(1 / n)
}

function radiusOf(tris: THREE.Vector3[][], c: THREE.Vector3): number {
  let r = 0
  for (const tri of tris) for (const p of tri) r = Math.max(r, p.distanceTo(c))
  return r
}

/**
 * The card's inks for a torus of reduced modulus τ̂. The hue is the house `inksFor` hue (so
 * the colour is a function on moduli space, continuous across its seams), laid on as
 * coloured card stock: a mid-light outside, a pale tint of it inside, a deep crease of the
 * same hue, and two loop inks chosen to stand off the card.
 */
export function paperInks(tau: { re: number; im: number }, look: 'paper' | 'dark', inksFor: (t: { re: number; im: number }, l: 'paper' | 'dark') => { a: string; b: string; hue: number }): PaperInks {
  const k = inksFor(tau, look)
  const a = k.a.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)/)!
  const C = Number(a[2]), h = Number(a[3])
  const height = Math.max(0, Math.min(1, (tau.im - 0.866) / 1.4))
  const L = 0.62 - 0.05 * height
  const warm = h > 300 || h < 60
  return {
    front: oklch(L, C * 0.9, h),
    back: oklch(0.87, C * 0.42, h + 10),
    crease: oklch(0.34, C * 0.6, h),
    loops: warm ? [oklch(0.52, 0.12, 195), oklch(0.45, 0.17, 275)] : [oklch(0.6, 0.2, 32), oklch(0.74, 0.16, 75)],
  }
}
