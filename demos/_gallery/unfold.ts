/**
 * unfold — choose a good spanning tree for unfolding a paper torus onto a table.
 *
 * Any spanning tree of the dual graph cuts the torus into a net: the net's triangles are
 * the same sixteen, laid out by reflecting across the tree's hinges, so the lattice texture
 * (a function on ℝ²/Λ) and the intrinsic loops are unchanged — only WHICH edges are cut, and
 * where the pieces sit in the plane, depend on the tree.
 *
 * For the gallery we want an unfolding a viewer can follow: the torus rests on the table on
 * one of its own faces (a face of the convex hull, so nothing is below it), that face is the
 * root and never moves, and the net grows outward from it. So: roots are hull faces; trees are
 * breadth-first from the root (shallow, bushy) with seeded random tie-breaking; a tree is
 * admissible only if its flat net does not overlap itself; among those, prefer few levels,
 * then a compact net.
 *
 * Pure geometry, no three.js.
 */
import type { Triangulation } from '@core/topology/triangulation.ts'

type V3 = [number, number, number]
type V2 = [number, number]

export interface TreeEdge { t: number; parent: number; a: number; b: number; depth: number }
export interface UnfoldTree { root: number; edges: TreeEdge[]; depth: number }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.sqrt(dot(a, a))

function mulberry(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Dual adjacency: for each triangle, its neighbours across each edge. */
export function dualAdjacency(triang: Triangulation): { n: number; a: number; b: number }[][] {
  const F = triang.triangles.length
  const byEdge = new Map<string, number[]>()
  triang.triangles.forEach((tri, t) => {
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3]
      const key = a < b ? `${a},${b}` : `${b},${a}`
      ;(byEdge.get(key) ?? byEdge.set(key, []).get(key)!).push(t)
    }
  })
  const adj: { n: number; a: number; b: number }[][] = Array.from({ length: F }, () => [])
  for (const [key, ts] of byEdge) {
    if (ts.length !== 2) continue
    const [a, b] = key.split(',').map(Number)
    adj[ts[0]].push({ n: ts[1], a, b })
    adj[ts[1]].push({ n: ts[0], a, b })
  }
  return adj
}

/** Lay the net flat for a tree: 2D corners per triangle (indexed by the triangle's own vertex order). */
function layFlat(triang: Triangulation, P: V3[], tree: UnfoldTree): V2[][] {
  const F = triang.triangles.length
  const out: V2[][] = new Array(F)
  const d = (u: number, v: number) => len(sub(P[u], P[v]))
  const [r0, r1, r2] = triang.triangles[tree.root]
  const l01 = d(r0, r1), l02 = d(r0, r2), l12 = d(r1, r2)
  const x = (l01 * l01 + l02 * l02 - l12 * l12) / (2 * l01)
  const pos = new Map<number, V2>()
  pos.set(r0, [0, 0]); pos.set(r1, [l01, 0]); pos.set(r2, [x, Math.sqrt(Math.max(0, l02 * l02 - x * x))])
  out[tree.root] = triang.triangles[tree.root].map((v) => pos.get(v)!) as V2[]
  for (const e of tree.edges) {
    const par = out[e.parent], ptri = triang.triangles[e.parent]
    const A = par[ptri.indexOf(e.a)], B = par[ptri.indexOf(e.b)]
    const pc = par[ptri.findIndex((v) => v !== e.a && v !== e.b)]
    const c = triang.triangles[e.t].find((v) => v !== e.a && v !== e.b)!
    const la = d(c, e.a), lb = d(c, e.b), lab = Math.hypot(B[0] - A[0], B[1] - A[1])
    const ux = (B[0] - A[0]) / lab, uy = (B[1] - A[1]) / lab
    const s = (la * la - lb * lb + lab * lab) / (2 * lab)
    const h = Math.sqrt(Math.max(0, la * la - s * s))
    // the side opposite the parent's third corner
    const side = (pc[0] - A[0]) * -uy + (pc[1] - A[1]) * ux > 0 ? -1 : 1
    const C: V2 = [A[0] + s * ux + side * h * -uy, A[1] + s * uy + side * h * ux]
    out[e.t] = triang.triangles[e.t].map((v) => (v === e.a ? A : v === e.b ? B : C)) as V2[]
  }
  return out
}

/** Do two triangles' interiors overlap? (separating axis, with a small inward tolerance) */
function overlap(T: V2[], U: V2[], eps: number): boolean {
  for (const S of [T, U]) {
    for (let k = 0; k < 3; k++) {
      const a = S[k], b = S[(k + 1) % 3]
      const nx = -(b[1] - a[1]), ny = b[0] - a[0]
      const proj = (Q: V2[]) => Q.map((q) => q[0] * nx + q[1] * ny)
      const p = proj(T), q = proj(U)
      const L = Math.hypot(nx, ny)
      if (Math.max(...p) <= Math.min(...q) + eps * L || Math.max(...q) <= Math.min(...p) + eps * L) return false
    }
  }
  return true
}

export function chooseUnfoldTree(triang: Triangulation, positions: ArrayLike<number>, trials = 400): UnfoldTree & { net: V2[][] } {
  const F = triang.triangles.length
  const P: V3[] = Array.from({ length: triang.vertexCount }, (_, v) => [positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]])
  let six = 0
  for (const [a, b, c] of triang.triangles) six += dot(P[a], cross(P[b], P[c]))
  const sgn = six >= 0 ? 1 : -1
  let scale = 0
  for (const p of P) scale = Math.max(scale, len(p))

  // hull faces: every vertex on the inner side of the face's plane
  const hull: number[] = []
  const slack: number[] = []
  triang.triangles.forEach(([a, b, c], t) => {
    const n = cross(sub(P[b], P[a]), sub(P[c], P[a]))
    const L = len(n)
    let mx = -Infinity
    for (const p of P) mx = Math.max(mx, (sgn * dot(sub(p, P[a]), n)) / L)
    slack.push(mx)
    if (mx < 1e-9 * scale) hull.push(t)
  })
  const roots = hull.length ? hull : [slack.indexOf(Math.min(...slack))]

  const adj = dualAdjacency(triang)
  const rand = mulberry(11)
  let best: (UnfoldTree & { net: V2[][]; score: number }) | null = null
  for (const root of roots) {
    for (let k = 0; k < trials; k++) {
      const depth = new Array(F).fill(-1)
      depth[root] = 0
      const edges: TreeEdge[] = []
      let frontier = [root]
      while (frontier.length) {
        const next: number[] = []
        // random tie-breaking: shuffle the frontier and each neighbour list
        const fr = k === 0 ? frontier : frontier.map((t) => [rand(), t] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1])
        for (const t of fr) {
          const ns = k === 0 ? adj[t] : adj[t].map((e) => [rand(), e] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1])
          for (const e of ns) if (depth[e.n] < 0) { depth[e.n] = depth[t] + 1; edges.push({ t: e.n, parent: t, a: e.a, b: e.b, depth: depth[e.n] }); next.push(e.n) }
        }
        frontier = next
      }
      const tree = { root, edges, depth: Math.max(...depth) }
      const net = layFlat(triang, P, tree)
      let bad = false
      for (let i = 0; i < F && !bad; i++) for (let j = i + 1; j < F && !bad; j++) if (overlap(net[i], net[j], 1e-6 * scale)) bad = true
      if (bad) continue
      // compactness: radius of the net about its centroid
      let cx = 0, cy = 0
      for (const T of net) for (const p of T) { cx += p[0]; cy += p[1] }
      cx /= 3 * F; cy /= 3 * F
      let r = 0
      for (const T of net) for (const p of T) r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy))
      const score = tree.depth * 10 + r / scale
      if (!best || score < best.score) best = { ...tree, net, score }
    }
  }
  if (!best) throw new Error('no non-overlapping BFS unfolding found')
  return best
}
