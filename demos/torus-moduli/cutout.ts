/**
 * cutout — a cut-and-fold sheet of the net in the info panel: the sheet as data, an arrangement
 * the reader may change (`./cutoutEditor.ts`), the one-page PDF, and the sheet's lines alone as an
 * SVG, all made in the page.
 *
 * THE ARRANGEMENT starts as the net of the panel exactly: `developNet` of the same positions, the
 * same tree of faces, seen from the side the panel's camera sees it from (the net's +z side, the
 * plane drawn with x to the right and y up), scaled to fill the page (A4, or A3 with `paper`),
 * portrait or landscape, whichever holds it larger. It is not turned or mirrored. The reader may then move a face
 * across one of its seams: the torus is flat, so the two copies of a seam differ by a
 * translation, a period of the torus, and the face is translated by it. An arrangement is
 * therefore one translation per face and, for each seam, which of its two copies carries the
 * glue tab. Which edges are folds and which are seams is read off the page: an edge whose two
 * copies land on the same line is a fold (the paper stays joined there), every other one is a
 * seam with two copies on the outline.
 *
 * THE CODING is that of the fold nets of the square and hex paper
 * (`square-exact/paper-dev/figgen/make-fold-nets.py`) and of the print sheets
 * (`paper-tori-print-sheets`): a mountain crease is green dash-dot, a valley purple dashed,
 * 1.05 pt wide with the dash lengths of those sheets, and a cut line is solid black. Mountain
 * and valley are seen from the printed side: the angle between the two faces measured on that
 * side is above 180° for a mountain (fold away from you) and below for a valley. Two independent
 * tests decide it, as in `dihedral_table` there, and they must agree.
 *
 * The printed side is the side the panel shows, so which side of the torus it ends up on depends
 * on the orientation of the row's coordinates (the signed volume). `mirrorSheet` prints the sheet
 * on the other side of the paper instead — the page reflected, mountain and valley swapped, the
 * same torus — the move those sheets make to put the printed side outside. The editor offers it
 * as "mirror" and turns it on when the coordinates would otherwise print the inside, so the
 * default is the outside, as in `domainModel`.
 *
 * GLUE TABS follow the rule of those sheets: a tab sits on one of the two copies of a seam, it
 * is a ledge clipped to the face it is glued behind (laid across the seam), 1.2 mm clear of that
 * face's other two edges, so no tab ever spans a crease. It keeps 0.5 mm from every face of the
 * net but its own and 1 mm from every other tab, and it is at least 2.5 mm deep and 4 mm long
 * with 20 mm² of area, or it is left out. A ledge that would end within that 1 mm of another tab
 * is cut back at that end, 1.5 mm at a time, as far as needed and down to 60% of its seam; only
 * below that does a short tab centred on the seam take its place. Its base is the fold the seam takes once glued and is
 * drawn as that crease. A seam's two copies carry the same letter. On the first layout the
 * tabs' sides are chosen as in `place_tabs` there (fewest options first, backtracking); after
 * that the arrangement says on which copy each tab sits.
 *
 * SLIDE-IN TABS (`slits`) need no glue. A tab and the face it lies on are joined slit into slit,
 * as two cards are stood across each other. The tab is slit square to its base at the thirds of
 * the base (`./slits.ts`, as the margin of the domain sheet: once in the middle of a short tab, not
 * at all on a very short one), from its far edge half way down (`SLIT_PART`). The face across the
 * seam is slit at the same places, from its edge the other half of the way in. Slid into each
 * other until the slits' ends meet, the tab's base lies on the face's edge, and from slit to slit
 * the tab is over and under the face in turn. The mouths of all these slits are rounded. A third
 * that lies on top is seen, so with colours a slide-in tab takes the colour of the face it lies
 * on, not the grey of a glue tab.
 *
 * FOLDED LEDGES (`hems`) stiffen the edges that carry no tab. Every copy of a seam without a tab
 * gets a ledge `TAB_H` deep, folded back flat behind its own face: a mountain fold through 360°,
 * a mountain on either side of the paper, so `mirrorSheet` leaves it one. Folded back, the ledge
 * lies on the back of its face, so on the sheet it is the reflection in the copy of the strip of
 * that face along the copy: 1.2 mm clear of the face's other two creases and, at the two ends,
 * nearer to this copy than to those creases (so two ledges on one face never meet once folded).
 * It keeps clear of the net, the tabs and the other ledges on the sheet, and once folded of the
 * tabs of other seams glued behind its face, shaved back at an end or made shallower where it
 * would not, and left out where nothing fits. The tab of the same seam is glued (or slid) onto it.
 * With slide-in tabs the in-cuts of the face stay where they are and run on through the fold into
 * the ledge as their reflection, so after folding both layers are slit at the same place. The
 * ledges are grey, whatever the colours.
 *
 * Pure apart from the TextEncoder.
 */

import type { Triangulation } from '@core/topology/triangulation.ts';
import { developNet } from '@core/moduli/develop.ts';
import { slitStrip, span, clipHalf, TWO_SLITS, ONE_SLIT, SLIT_ROUND, ARC_STEPS } from './slits';

export type V2 = readonly [number, number];
type V3 = readonly [number, number, number];

export interface CutoutInfo {
  /** First line of the header. */
  readonly title: string;
  /** Second line: which torus, its modulus. ASCII only (the standard PDF font). */
  readonly subtitle: string;
  /**
   * One fill per face, in the triangulation's face order, or absent for bare paper. The caller
   * owns the meaning: the symmetric-paper-tori viewer passes its sigma-pair pastels, so a face
   * and its partner come out the same colour on the sheet as on the screen. The mirror keeps
   * face numbers, so these still line up on a mirrored sheet.
   */
  readonly faceColours?: readonly Rgb[];
  /**
   * Whether the sheet carries any text: the header, the instructions, the legend and the seam
   * letters. Default true. The letters are left out anyway when the faces are coloured.
   */
  readonly text?: boolean;
}

// ---- the coding of the fold nets ----
export type Rgb = readonly [number, number, number];
export const CUT_C: Rgb = [0x11 / 255, 0x11 / 255, 0x11 / 255];
export const MOUNTAIN_C: Rgb = [0x1b / 255, 0x78 / 255, 0x37 / 255];
export const VALLEY_C: Rgb = [0x76 / 255, 0x2a / 255, 0x83 / 255];
export const TAB_FC: Rgb = [0xf2 / 255, 0xf2 / 255, 0xf2 / 255];
/** A folded ledge. */
export const HEM_FC: Rgb = [0.8, 0.8, 0.8];
export const LETTER_C: Rgb = [0.45, 0.45, 0.45];
export const CREASE_LW = 1.05;                                 // pt
// matplotlib scales a dash pattern by the line width: (7.5, 2.2, 1.2, 2.2) and (5, 3) at 1.05 pt
export const MOUNTAIN_DASH = [7.5, 2.2, 1.2, 2.2].map((x) => x * CREASE_LW);
export const VALLEY_DASH = [5.0, 3.0].map((x) => x * CREASE_LW);
export const CUT_LW = 0.4, TAB_LW = 0.35;

// ---- the page, in mm ----
/** The paper a sheet can be laid out on, portrait, in mm. The modules lay out on A4 unless told; the editors default to A3. */
export const PAPERS = { A4: [210, 297], A3: [297, 420] } as const satisfies Record<string, V2>;
export type Paper = keyof typeof PAPERS;
export const MARGIN = 11, TAB_ROOM = 6, HEADER = 26;
/** The white around a sheet without text, in mm: no header, and just enough edge for a printer. */
export const PRINT_MARGIN = 6;
export const TAB_H = 6;
/**
 * How far a slide-in tab is slit, from its far edge, as a part of its depth. The face it slides onto is slit over the
 * rest, from its edge. At 1 the tab would be cut into separate pieces down to its base and the face left whole.
 */
export const SLIT_PART = 0.5;
const TAB_MIN_DEPTH = 2.5, TAB_MIN_BASE = 4, TAB_MIN_AREA = 20;
const TAB_FACE_CLEAR = 1.2, TAB_NET_CLEAR = 0.5, TAB_TAB_CLEAR = 1.0;
/** A folded ledge keeps this far from the bisector it ends along, 0.5 mm from what is glued behind its face, and its ends 0.5 mm from an in-cut. */
const HEM_MITRE = 0.25, HEM_GLUED_CLEAR = 0.5, HEM_CUT_CLEAR = 0.5;
/**
 * A ledge that would end too near another tab is offered cut back as well: by `TAB_TRIM` mm at a time, at most
 * `TAB_TRIMS` times in all (at one end, or shared between the two), and to no less than `TAB_TRIM_MIN` of its seam.
 */
const TAB_TRIM = 1.5, TAB_TRIMS = 8, TAB_TRIM_MIN = 0.6;

const sub3 = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross3 = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot3 = (p: V3, q: V3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (o: V2, a: V2, b: V2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const dist = (p: V2, q: V2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const ekey = (u: number, v: number): string => (u < v ? `${u}-${v}` : `${v}-${u}`);

/** Mountain or valley for every edge, seen from the side the faces' normals point to. */
export function creaseKinds(triang: Triangulation, positions: ArrayLike<number>): Map<string, 'mountain' | 'valley'> {
  const P = (v: number): V3 => [positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]];
  const faces = triang.triangles;
  const byEdge = new Map<string, number[]>();
  faces.forEach((f, t) => { for (let k = 0; k < 3; k++) { const key = ekey(f[k], f[(k + 1) % 3]); byEdge.set(key, [...(byEdge.get(key) ?? []), t]); } });
  const out = new Map<string, 'mountain' | 'valley'>();
  for (const [key, ts] of byEdge) {
    if (ts.length !== 2) throw new Error(`edge ${key} lies in ${ts.length} faces`);
    const [t1, t2] = ts, f1 = faces[t1], f2 = faces[t2];
    const [u, w] = key.split('-').map(Number);
    const i = f1.indexOf(u);
    const [U, W] = f1[(i + 1) % 3] === w ? [u, w] : [w, u];
    const pA = f1.find((x) => x !== u && x !== w)!, pB = f2.find((x) => x !== u && x !== w)!;
    const nA = cross3(sub3(P(W), P(U)), sub3(P(pA), P(U)));
    const nB = cross3(sub3(P(U), P(W)), sub3(P(pB), P(W)));
    const s = dot3(cross3(nA, nB), sub3(P(W), P(U)));
    // second opinion: does the neighbour's apex sit on the printed side of this face's plane?
    const apexSide = dot3(sub3(P(pB), P(W)), nA);
    if ((s < 0) !== (apexSide > 0)) throw new Error(`the two dihedral sign tests disagree on edge ${key}`);
    out.set(key, s < 0 ? 'valley' : 'mountain');
  }
  return out;
}

/** The printed side is the side the face normals point to: is that the outside of the solid? */
export function normalsPointOut(triang: Triangulation, positions: ArrayLike<number>): boolean {
  let vol = 0;
  for (const [a, b, c] of triang.triangles) {
    const A: V3 = [positions[3 * a], positions[3 * a + 1], positions[3 * a + 2]];
    const B: V3 = [positions[3 * b], positions[3 * b + 1], positions[3 * b + 2]];
    const C: V3 = [positions[3 * c], positions[3 * c + 1], positions[3 * c + 2]];
    vol += dot3(A, cross3(B, C));
  }
  return vol > 0;
}

// ---- convex polygons ----
/** Keep the part of `poly` on the left of the directed line a → b, moved left by `off`. */
export function clipLeft(poly: V2[], a: V2, b: V2, off: number): V2[] {
  const L = dist(a, b), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
  const side = (p: V2): number => (p[0] - a[0]) * nx + (p[1] - a[1]) * ny - off;
  const out: V2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  return out;
}
export function area(poly: readonly V2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; }
  return s / 2;
}
export function pointSeg(p: V2, a: V2, b: V2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function segsCross(a: V2, b: V2, c: V2, d: V2): boolean {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
export function inside(p: V2, poly: readonly V2[]): boolean {
  let pos = false, neg = false;
  for (let i = 0; i < poly.length; i++) { const c = cross(poly[i], poly[(i + 1) % poly.length], p); if (c > 0) pos = true; if (c < 0) neg = true; }
  return !(pos && neg);
}
/** The distance between two convex polygons, 0 if they meet. */
function polyDistance(P: readonly V2[], Q: readonly V2[]): number {
  if (inside(P[0], Q) || inside(Q[0], P)) return 0;
  let best = Infinity;
  for (let i = 0; i < P.length; i++) for (let j = 0; j < Q.length; j++) {
    const a = P[i], b = P[(i + 1) % P.length], c = Q[j], d = Q[(j + 1) % Q.length];
    if (segsCross(a, b, c, d)) return 0;
    best = Math.min(best, pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
  }
  return best;
}
/** The part of the segment p q inside a counter-clockwise convex polygon, its boundary included, or null. */
function clipSegment(p: V2, q: V2, poly: readonly V2[]): [V2, V2] | null {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1];
    const fp = ex * (p[1] - a[1]) - ey * (p[0] - a[0]), fd = ex * dy - ey * dx;                // left of a → b is inside
    if (Math.abs(fd) < 1e-15) { if (fp < -1e-12) return null; continue; }
    const t = -fp / fd;
    if (fd > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [[p[0] + t0 * dx, p[1] + t0 * dy], [p[0] + t1 * dx, p[1] + t1 * dy]];
}
/** The area two counter-clockwise convex polygons have in common. */
function overlapArea(P: readonly V2[], Q: readonly V2[]): number {
  let poly = P.slice();
  for (let i = 0; i < Q.length && poly.length; i++) poly = clipLeft(poly, Q[i], Q[(i + 1) % Q.length], 0);
  return poly.length >= 3 ? Math.abs(area(poly)) : 0;
}

// ======================================================================================
// the model and the arrangement
// ======================================================================================

/** What does not change while the reader rearranges: the torus, its development, its folds. */
export interface CutoutModel {
  readonly triang: Triangulation;
  /** Each face's corners in the engine's development, in the triangulation's corner order. */
  readonly corners: readonly (readonly V2[])[];
  readonly kinds: ReadonlyMap<string, 'mountain' | 'valley'>;
  readonly printedOutside: boolean;
  /** The two faces of each edge. */
  readonly edgeFaces: ReadonlyMap<string, readonly [number, number]>;
}

export function cutoutModel(triang: Triangulation, positions: ArrayLike<number>): CutoutModel {
  const net = developNet(triang, positions);
  const edgeFaces = new Map<string, [number, number]>();
  triang.triangles.forEach((f, t) => {
    for (let k = 0; k < 3; k++) {
      const key = ekey(f[k], f[(k + 1) % 3]), got = edgeFaces.get(key);
      edgeFaces.set(key, got ? [got[0], t] : [t, -1]);
    }
  });
  return {
    triang, corners: net.corners.map((tri) => tri.map((p) => [p[0], p[1]] as V2)),
    kinds: creaseKinds(triang, positions), printedOutside: normalsPointOut(triang, positions), edgeFaces,
  };
}

/** One translation per face (in the development's units), and the face whose copy of each seam carries its tab. */
export interface Arrangement {
  readonly offset: readonly V2[];
  /** Seam (edge key) → the face carrying its tab. A seam missing here is placed automatically. */
  readonly tabFace: ReadonlyMap<string, number>;
}

export function initialArrangement(model: CutoutModel): Arrangement {
  const blank: Arrangement = { offset: model.corners.map(() => [0, 0] as V2), tabFace: new Map() };
  // the first layout chooses the tabs' sides; from then on the arrangement keeps them
  const sheet = layoutSheet(model, blank);
  return { offset: blank.offset, tabFace: new Map(sheet.tabs.map((t) => [t.seam, t.face])) };
}

// ======================================================================================
// the sheet: everything on the page, in mm
// ======================================================================================

export interface Copy {
  readonly seam: string;                 // the edge key
  readonly letter: string;
  readonly edge: readonly [number, number];
  readonly face: number;
  readonly A: V2;                        // the copy's two ends on the page, A then B with the face on the left
  readonly B: V2;
  readonly mate: readonly [V2, V2, V2];  // the face glued here, laid across the seam: A, B, apex
  readonly mateFace: number;
}
export interface Tab {
  readonly seam: string; readonly face: number; readonly copy: Copy; readonly poly: V2[]; readonly P0: V2; readonly P1: V2;
  /**
   * A slide-in tab only: the tab between its slits, along the base from P0 to P1, the rounded mouths taken off. That is
   * what is filled. The slits stop half way, so these hang together; `poly` stays the tab before it was slit.
   */
  readonly pieces?: readonly V2[][];
}
export interface Line {
  readonly a: V2; readonly b: V2; readonly kind: 'mountain' | 'valley' | 'cut'; readonly width: number; readonly edge?: readonly [number, number];
  /** The fold of a folded ledge: a mountain on either side of the paper. */
  readonly hem?: true;
}
/** A ledge on a copy without a tab, folded back flat behind its own face. */
export interface Hem {
  readonly seam: string;
  readonly face: number;
  readonly copy: Copy;
  /** The ledge on the page, beyond the copy, counter-clockwise. */
  readonly poly: V2[];
  /** Its fold on the copy runs from P0 to P1 (in the copy's direction, A to B). */
  readonly P0: V2;
  readonly P1: V2;
}

export interface Sheet {
  readonly paper: Paper;
  readonly W: number;
  readonly H: number;
  readonly page: 'portrait' | 'landscape';
  /** Millimetres per unit length of the torus. */
  readonly scale: number;
  /** The angle, in degrees, by which the development is turned on the page (0 when there is text). */
  readonly turn: number;
  /** From the development (with a face's translation added) to the page. */
  readonly toPage: (p: V2) => V2;
  /** Each face on the page. */
  readonly tris: readonly (readonly [V2, V2, V2])[];
  /** Each face's folds: how many of its edges join it to another face on the page. */
  readonly folds: readonly number[];
  /** For each face, the faces it is joined to by a fold. */
  readonly adjacency: readonly (readonly number[])[];
  readonly copies: readonly Copy[];
  readonly tabs: readonly Tab[];
  /** The folded ledges, with `hems`: on the copies without a tab, where one fits. */
  readonly hems: readonly Hem[];
  /** Seams the arrangement wants a tab on but where none fits. */
  readonly missingTabs: readonly string[];
  readonly lines: readonly Line[];
  readonly letters: readonly { readonly text: string; readonly at: V2; readonly size: number }[];
  /** Pairs of faces that overlap on the page: the sheet would not cut out in one piece. */
  readonly overlaps: readonly (readonly [number, number])[];
  readonly printedSide: 'outside' | 'inside';
  readonly creases: { readonly mountain: number; readonly valley: number };
  readonly seams: number;
}

/** The faces of an arrangement in the development's units. */
function placed(model: CutoutModel, arr: Arrangement): V2[][] {
  return model.corners.map((tri, f) => tri.map((p) => [p[0] + arr.offset[f][0], p[1] + arr.offset[f][1]] as V2));
}
/** Is the edge `key` a fold on the page (its two copies on one line) in these placed faces? */
function joined(model: CutoutModel, faces: V2[][], key: string): boolean {
  const [t1, t2] = model.edgeFaces.get(key)!;
  const [u, v] = key.split('-').map(Number), T = model.triang.triangles;
  const P = (t: number, w: number): V2 => faces[t][T[t].indexOf(w)];
  const tol = 1e-7 * (1 + Math.abs(P(t1, u)[0]) + Math.abs(P(t1, u)[1]));
  return dist(P(t1, u), P(t2, u)) < tol && dist(P(t1, v), P(t2, v)) < tol;
}

/**
 * `text`: is there a header on the page (default true)? Without one the net takes the whole page but `PRINT_MARGIN`, and
 * is turned as well: by `turn` degrees if given, else by the angle (in half degrees) at which it prints largest.
 * `slits`: are the tabs slide-in tabs, slit and joined to slits in the faces they lie on (default false: glue tabs)?
 * The tabs are placed the same either way.
 * `hems`: does every copy without a tab get a ledge folded back behind its face (default false)? The tabs are placed
 * first and the same either way.
 * `paper`: A4 (the default) or A3.
 */
export function layoutSheet(model: CutoutModel, arr: Arrangement,
                            opts: { readonly text?: boolean; readonly turn?: number; readonly slits?: boolean; readonly hems?: boolean; readonly paper?: Paper } = {}): Sheet {
  const T = model.triang.triangles;
  const faces = placed(model, arr);
  const local = (t: number, v: number): number => T[t].indexOf(v);

  // ---- the page: the arrangement as large as the page holds it, under the header if there is text, turned if not ----
  const paper = opts.paper ?? 'A4', A4: V2 = PAPERS[paper];
  const text = opts.text ?? true, M = text ? MARGIN : PRINT_MARGIN, head = text ? HEADER : 0;
  const pts = faces.flat();
  const fitTurned = (deg: number) => {
    const c = Math.cos((deg * Math.PI) / 180), si = Math.sin((deg * Math.PI) / 180);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) {
      const u = c * x - si * y, v = si * x + c * y;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    const fitIn = (W: number, H: number): number => Math.min((W - 2 * (M + TAB_ROOM)) / (x1 - x0), (H - 2 * (M + TAB_ROOM) - head) / (y1 - y0));
    const portrait = fitIn(A4[0], A4[1]), landscape = fitIn(A4[1], A4[0]);
    return { deg, c, si, x0, x1, y0, y1, s: Math.max(portrait, landscape), page: (portrait >= landscape ? 'portrait' : 'landscape') as 'portrait' | 'landscape' };
  };
  let fit = fitTurned(text ? 0 : opts.turn ?? 0);
  if (!text && opts.turn === undefined) for (let d = 0.5; d < 180; d += 0.5) { const f = fitTurned(d); if (f.s > fit.s) fit = f; }
  const { s, page, c, si, x0, x1, y0, y1 } = fit;
  const [PW, PH] = page === 'portrait' ? A4 : [A4[1], A4[0]] as V2;
  const bodyH = PH - head;
  const ox = PW / 2 - s * (x0 + x1) / 2, oy = bodyH / 2 - s * (y0 + y1) / 2;
  const toPage = (p: V2): V2 => [ox + s * (c * p[0] - si * p[1]), oy + s * (si * p[0] + c * p[1])];
  const tris = faces.map((tri) => [toPage(tri[0]), toPage(tri[1]), toPage(tri[2])] as [V2, V2, V2]);

  // ---- folds and seams, read off the page ----
  const allKeys = [...model.edgeFaces.keys()];
  const seamKeys = allKeys.filter((k) => !joined(model, faces, k)).sort();
  const seamSet = new Set(seamKeys);
  const folds = T.map((f) => [0, 1, 2].filter((k) => !seamSet.has(ekey(f[k], f[(k + 1) % 3]))).length);
  const adjacency = T.map((f, t) => [0, 1, 2].map((k) => ekey(f[k], f[(k + 1) % 3])).filter((key) => !seamSet.has(key))
    .map((key) => { const [a, b] = model.edgeFaces.get(key)!; return a === t ? b : a; }));
  const letterOf = new Map(seamKeys.map((k, i) => [k, i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26))]));
  const copies: Copy[] = [];
  for (const seam of seamKeys) {
    const [u, v] = seam.split('-').map(Number);
    const [f1, f2] = model.edgeFaces.get(seam)!;
    for (const [t, m] of [[f1, f2], [f2, f1]] as const) {
      // A → B with the face on the left: the face's own order of u and v
      const i = local(t, u);
      const [a, b] = T[t][(i + 1) % 3] === v ? [u, v] : [v, u];
      const A = tris[t][local(t, a)], B = tris[t][local(t, b)];
      // the mate, moved rigidly so that its copy of the edge lies on this one
      const Q = tris[m], qa = Q[local(m, a)], qb = Q[local(m, b)], qc = Q[3 - local(m, a) - local(m, b)];
      const rot = Math.atan2(B[1] - A[1], B[0] - A[0]) - Math.atan2(qb[1] - qa[1], qb[0] - qa[0]);
      const c = Math.cos(rot), sn = Math.sin(rot);
      const apex: V2 = [A[0] + c * (qc[0] - qa[0]) - sn * (qc[1] - qa[1]), A[1] + sn * (qc[0] - qa[0]) + c * (qc[1] - qa[1])];
      copies.push({ seam, letter: letterOf.get(seam)!, edge: [a, b], face: t, A, B, mate: [A, B, apex], mateFace: m });
    }
  }

  // ---- tabs: candidates on the copy the arrangement names (on both where it names none) ----
  const offPage = (poly: V2[]): boolean => poly.some((p) => p[0] < 5 || p[0] > PW - 5 || p[1] < 5 || p[1] > bodyH);
  const clearOfNet = (cp: Copy, poly: V2[]): number => Math.min(...tris.map((tri, k) => (k === cp.face ? Infinity : polyDistance(tri, poly))));
  /** Where a tab lies once glued: moved with the mate from across the seam to the mate's place on the page. */
  const glued = (cp: Copy, poly: V2[]): V2[] => {
    const m = cp.mateFace, [a, b] = cp.edge, qa = tris[m][local(m, a)], qb = tris[m][local(m, b)];
    const rot = Math.atan2(qb[1] - qa[1], qb[0] - qa[0]) - Math.atan2(cp.B[1] - cp.A[1], cp.B[0] - cp.A[0]);
    const c = Math.cos(rot), sn = Math.sin(rot);
    return poly.map((p) => [qa[0] + c * (p[0] - cp.A[0]) - sn * (p[1] - cp.A[1]), qa[1] + sn * (p[0] - cp.A[0]) + c * (p[1] - cp.A[1])] as V2);
  };
  interface Candidate extends Tab { readonly score: number; readonly glued: V2[] }
  const candidates = (cp: Copy): Candidate[] => {
    const { A, B } = cp, L = dist(A, B);
    const u: V2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const n: V2 = [u[1], -u[0]];                                          // to the right of A → B: away from the face
    const along = (p: V2): number => (p[0] - A[0]) * u[0] + (p[1] - A[1]) * u[1];
    const depthOf = (poly: V2[]): number => Math.max(...poly.map((p) => (p[0] - A[0]) * n[0] + (p[1] - A[1]) * n[1]));
    const [mA, mB, mC] = cp.mate;                                         // the mate runs B → A → apex counter-clockwise
    const out: Candidate[] = [];
    const accept = (poly: V2[], P0: V2, P1: V2, kind: number, h: number): void => {
      const i0 = poly.indexOf(P0);
      let cyc = [...poly.slice(i0), ...poly.slice(0, i0)];
      if (cyc[1] !== P1) cyc = [cyc[0], ...cyc.slice(1).reverse()];
      if (cyc[1] !== P1) return;
      out.push({ seam: cp.seam, face: cp.face, copy: cp, poly: cyc, P0, P1, score: kind * 1e6 + Math.round(h * 1000) * 1e2 + Math.min(99, along(P1) - along(P0)), glued: glued(cp, cyc) });
    };
    /** The ledge `h` deep on the copy's edge less `shaveA` at A and `shaveB` at B, clipped to the mate. None if that is too small or off the page. */
    const ledge = (h: number, taper: number, shaveA: number, shaveB: number): { poly: V2[]; P0: V2; P1: V2 } | null => {
      if (L - shaveA - shaveB < TAB_MIN_BASE) return null;
      const A1: V2 = [A[0] + shaveA * u[0], A[1] + shaveA * u[1]], B1: V2 = [B[0] - shaveB * u[0], B[1] - shaveB * u[1]];
      const inset = Math.min(taper * h, 0.25 * (L - shaveA - shaveB));
      let poly: V2[] = [A1, B1, [B1[0] + h * n[0] - inset * u[0], B1[1] + h * n[1] - inset * u[1]], [A1[0] + h * n[0] + inset * u[0], A1[1] + h * n[1] + inset * u[1]]];
      poly = clipLeft(clipLeft(poly, mA, mC, TAB_FACE_CLEAR), mC, mB, TAB_FACE_CLEAR);
      if (poly.length < 3) return null;
      const onBase = poly.filter((p) => Math.abs((p[0] - A[0]) * n[0] + (p[1] - A[1]) * n[1]) < 1e-9);
      if (onBase.length !== 2) return null;
      const [P0, P1] = onBase.sort((p, q) => along(p) - along(q));
      if (along(P1) - along(P0) < TAB_MIN_BASE || depthOf(poly) < TAB_MIN_DEPTH || Math.abs(area(poly)) < TAB_MIN_AREA || offPage(poly)) return null;
      return { poly, P0, P1 };
    };
    // the full-edge ledge, best height first, shaved back from whatever face it touches
    for (const h of [TAB_H, 0.8 * TAB_H, 0.62 * TAB_H, 0.48 * TAB_H, 0.36 * TAB_H, 0.28 * TAB_H]) {
      if (h < TAB_MIN_DEPTH) break;
      let found = false;
      for (const taper of [1.4, 1.0, 0.7]) {
        let shaveA = 0, shaveB = 0;
        for (let it = 0; it < 16; it++) {
          const made = ledge(h, taper, shaveA, shaveB);
          if (!made) break;
          const { poly, P0, P1 } = made;
          const offenders = tris.map((tri, k) => (k === cp.face ? Infinity : polyDistance(tri, poly)));
          const worst = offenders.reduce((bi, d, k) => (d < offenders[bi] ? k : bi), 0);
          if (offenders[worst] >= TAB_NET_CLEAR) {
            accept(poly, P0, P1, 2, h);
            // and the same ledge cut back further at one end or both, for where it would end too near another tab. These
            // rank below every ledge that is not cut back and above the centred trapezoids, so the search takes the
            // longest of them that fits, and only when no whole ledge does.
            for (let i = 0; i <= TAB_TRIMS; i++) for (let j = 0; i + j <= TAB_TRIMS; j++) {
              if (i + j === 0) continue;
              const cut = ledge(h, taper, shaveA + i * TAB_TRIM, shaveB + j * TAB_TRIM);
              if (cut && along(cut.P1) - along(cut.P0) >= TAB_TRIM_MIN * L && clearOfNet(cp, cut.poly) >= TAB_NET_CLEAR) accept(cut.poly, cut.P0, cut.P1, 1.5, h);
            }
            found = true; break;
          }
          // shave the end nearer the closest offending face
          const tri = tris[worst], cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          if (along([cx, cy]) < (along(P0) + along(P1)) / 2) shaveA += Math.max(2, 0.05 * L); else shaveB += Math.max(2, 0.05 * L);
        }
        if (found) break;
      }
    }
    // the centred trapezoid ladder, wholly inside the mate
    for (const h of [TAB_H, 0.8 * TAB_H, 0.62 * TAB_H, 0.48 * TAB_H, 0.36 * TAB_H, 0.28 * TAB_H, 0.22 * TAB_H]) {
      if (h < TAB_MIN_DEPTH) break;
      for (const frac of [0.5, 0.42, 0.34, 0.28, 0.22, 0.17]) {
        const base = frac * L;
        if (base < TAB_MIN_BASE) continue;
        const t0 = 0.5 * (1 - frac);
        const P0: V2 = [A[0] + t0 * L * u[0], A[1] + t0 * L * u[1]], P1: V2 = [B[0] - t0 * L * u[0], B[1] - t0 * L * u[1]];
        for (const taper of [1.4, 1.0, 0.7]) {
          const inset = Math.min(taper * h, 0.4 * base);
          const poly: V2[] = [P0, P1, [P1[0] + h * n[0] - inset * u[0], P1[1] + h * n[1] - inset * u[1]], [P0[0] + h * n[0] + inset * u[0], P0[1] + h * n[1] + inset * u[1]]];
          const clipped = clipLeft(clipLeft(poly, mA, mC, 1.0), mC, mB, 1.0);
          if (clipped.length !== 4 || Math.abs(area(clipped) - area(poly)) > 1e-9) continue;   // wholly inside
          if (Math.abs(area(poly)) < TAB_MIN_AREA || offPage(poly) || clearOfNet(cp, poly) < TAB_NET_CLEAR) continue;
          accept(poly, P0, P1, 1, h);
          break;
        }
      }
    }
    return out.sort((p, q) => q.score - p.score);
  };
  const seamOptions = seamKeys.map((seam) => {
    const want = arr.tabFace.get(seam);
    return copies.filter((c) => c.seam === seam && (want === undefined || c.face === want)).flatMap(candidates).sort((p, q) => q.score - p.score);
  });
  const order = seamOptions.map((_, k) => k).sort((p, q) => seamOptions[p].length - seamOptions[q].length);
  const compatible = (c: Candidate, placedTabs: Candidate[]): boolean => placedTabs.every((o) => polyDistance(o.poly, c.poly) >= TAB_TAB_CLEAR
    && (o.copy.mateFace !== c.copy.mateFace || polyDistance(o.glued, c.glued) >= 0.5));
  // depth first, best option first; a seam may stay without a tab if nothing fits
  let best: Candidate[] = [], bestCount = -1, nodes = 0;
  const search = (k: number, placedTabs: Candidate[]): void => {
    if (++nodes > 50000) return;
    if (k === order.length) { if (placedTabs.length > bestCount) { best = placedTabs.slice(); bestCount = placedTabs.length; } return; }
    if (placedTabs.length + (order.length - k) <= bestCount) return;
    for (const c of seamOptions[order[k]]) if (compatible(c, placedTabs)) { placedTabs.push(c); search(k + 1, placedTabs); placedTabs.pop(); if (bestCount === order.length) return; }
    search(k + 1, placedTabs);
  };
  search(0, []);
  // ---- slide-in tabs: every tab slit square to its base, at the thirds of the base (once in the middle of a short
  // tab, not at all on a very short one), from its far edge over `SLIT_PART` of its depth, and the face it lies on slit
  // at the same places from its edge over the rest. All mouths are rounded. `cutOf` is what is cut for such a tab, as
  // polylines: what the mouths leave of its outline, the base left out, and the slits with the arcs of their mouths.
  // `faceCuts` are the slits in the faces, and `gapsOf` what their mouths take out of the face's copy of the seam.
  const cutOf = new Map<Tab, V2[][]>();
  const faceCuts: V2[][] = [];
  const gapsOf = new Map<Copy, [V2, V2][]>();
  /** The in-cuts of each face copy: where each meets the copy (one point, or the two ends of its rounded mouth) and its polylines. */
  const incutsOf = new Map<Copy, { ends: V2[]; paths: V2[][] }[]>();
  const slitTab = (t: Tab): Tab => {
    const { P0, P1 } = t, L = dist(P0, P1), ux = (P1[0] - P0[0]) / L, uy = (P1[1] - P0[1]) / L;
    // the tab in its own frame: the base on y = 0 from x = 0 to L, the tab below it
    const toF = (p: V2): V2 => { const dx = p[0] - P0[0], dy = p[1] - P0[1], y = -dx * uy + dy * ux; return [dx * ux + dy * uy, Math.abs(y) < 1e-9 ? 0 : y]; };
    const fromF = (p: V2): V2 => [P0[0] + p[0] * ux - p[1] * uy, P0[1] + p[0] * uy + p[1] * ux];
    const strip = t.poly.map(toF), depth = -Math.min(...strip.map((p) => p[1]));
    const at = L >= TWO_SLITS ? [L / 3, 2 * L / 3] : L >= ONE_SLIT ? [L / 2] : [];
    const r = Math.min(SLIT_ROUND, SLIT_PART * depth / 2);
    const cut = slitStrip(strip, at, r, SLIT_PART);
    const slit: Tab = { ...t, pieces: cut.pieces.map((piece) => piece.map(fromF)) };
    cutOf.set(slit, [...cut.edges.slice(1).flat(), ...cut.cuts].map((path) => path.map(fromF)));   // edge 0 is the base
    // the face it lies on, in the same frame: laid across the seam it is below y = 0 as well, its edge on y = 0. Its
    // slit at x runs from that edge down to where the tab's slit stops, and `glued` takes it to the face's own place.
    const other = copies.find((c) => c.seam === t.seam && c.face !== t.face)!;
    const onFace = (path: V2[]): V2[] => glued(t.copy, path.map(fromF));
    for (const x of at) {
      const far = span(strip, 0, x)?.[0];
      if (far === undefined) continue;
      const end = far * (1 - SLIT_PART), rf = Math.min(r, -end);
      if (-end < 1e-9) continue;
      const arc = (cx: number, from: number, to: number): V2[] => Array.from({ length: ARC_STEPS + 1 },
        (_, i) => { const th = from + (to - from) * i / ARC_STEPS; return [cx + rf * Math.cos(th), -rf + rf * Math.sin(th)] as V2; });
      const incuts = incutsOf.get(other) ?? [];
      incutsOf.set(other, incuts);
      if (rf > 0 && x - rf > 0 && x + rf < L) {
        const paths = [onFace(arc(x - rf, Math.PI / 2, 0)), onFace(arc(x + rf, Math.PI, Math.PI / 2))];   // from the edge to the slit, and back out
        if (-end - rf > 1e-9) paths.unshift(onFace([[x, -rf], [x, end]]));
        faceCuts.push(...paths);
        const [g0, g1] = onFace([[x - rf, 0], [x + rf, 0]]);
        gapsOf.set(other, [...(gapsOf.get(other) ?? []), [g0, g1]]);
        incuts.push({ ends: [g0, g1], paths });
      } else {
        const path = onFace([[x, 0], [x, end]]);
        faceCuts.push(path);
        incuts.push({ ends: [path[0]], paths: [path] });
      }
    }
    return slit;
  };
  const tabs: Tab[] = opts.slits ? best.map(slitTab) : best;
  const tabOf = new Map<Copy, Tab>(tabs.map((t) => [t.copy, t]));
  const missingTabs = seamKeys.filter((k) => arr.tabFace.has(k) && !tabs.some((t) => t.seam === k));

  // ---- folded ledges: every copy without a tab, the longest first, gets the reflection of the strip of its face along it ----
  const hems: Hem[] = [];
  /** For each ledge: its copy's frame (x along A → B, y into the face), its fold from b0 to b1, and the ledge in that frame. */
  const hemFrame = new Map<Copy, { toF: (p: V2) => V2; fromF: (p: V2) => V2; b0: number; b1: number; poly: V2[] }>();
  if (opts.hems) {
    for (const cp of copies.filter((c) => !tabOf.has(c)).sort((p, q) => dist(q.A, q.B) - dist(p.A, p.B))) {
      const F = cp.face, { A, B } = cp, L = dist(A, B);
      const u: V2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n: V2 = [-u[1], u[0]];                // n points into the face
      const toF = (p: V2): V2 => { const dx = p[0] - A[0], dy = p[1] - A[1], y = dx * n[0] + dy * n[1]; return [dx * u[0] + dy * u[1], Math.abs(y) < 1e-9 ? 0 : y]; };
      const fromF = (p: V2): V2 => [A[0] + p[0] * u[0] + p[1] * n[0], A[1] + p[0] * u[1] + p[1] * n[1]];
      const apex = toF(tris[F].find((p) => dist(p, A) > 1e-9 && dist(p, B) > 1e-9)!);
      const al = Math.atan2(apex[1], apex[0]), be = Math.atan2(apex[1], L - apex[0]);           // the face's angles at A and B
      // where the in-cuts of this face meet the copy: a ledge may not end in one or right beside it
      const mouths = (incutsOf.get(cp) ?? []).map(({ ends }) => {
        const xs = ends.map((p) => toF(p)[0]);
        return [Math.min(...xs) - HEM_CUT_CLEAR, Math.max(...xs) + HEM_CUT_CLEAR] as const;
      });
      /** The strip of the face along the copy, `h` deep, from x0 to x1, in the frame: where the ledge lies once folded. */
      const strip = (h: number, x0: number, x1: number): V2[] => {
        let f: V2[] = [[0, 0], [L, 0], apex];
        f = clipHalf(f, 0, -1, -h);
        f = clipHalf(f, Math.sin(al), -Math.cos(al), TAB_FACE_CLEAR);                              // clear of the creases at A and B
        f = clipHalf(f, -Math.sin(be), -Math.cos(be), TAB_FACE_CLEAR - L * Math.sin(be));
        f = clipHalf(f, Math.sin(al / 2), -Math.cos(al / 2), HEM_MITRE);                           // nearer to this copy than to them
        f = clipHalf(f, -Math.sin(be / 2), -Math.cos(be / 2), HEM_MITRE - L * Math.sin(be / 2));
        f = clipHalf(clipHalf(f, 1, 0, x0), -1, 0, -x1);
        f = f.map((p) => (Math.abs(p[1]) < 1e-9 ? [p[0], 0] as V2 : p));
        return f.filter((p, i) => dist(p, f[(i + 1) % f.length]) > 1e-9);
      };
      /** What the ledge would run into: on the sheet, or once folded behind its face. */
      const offender = (hem: V2[], folded: V2[]): V2[] | null => {
        if (offPage(hem)) return hem.filter((p) => p[0] < 5 || p[0] > PW - 5 || p[1] < 5 || p[1] > bodyH);
        for (let k = 0; k < tris.length; k++) if (k !== F && polyDistance(tris[k], hem) < TAB_NET_CLEAR) return [...tris[k]];
        for (const o of [...tabs, ...hems]) if (polyDistance(o.poly, hem) < TAB_TAB_CLEAR) return o.poly;
        for (const t of tabs) {
          if (t.copy.mateFace !== F || t.seam === cp.seam) continue;
          const g = glued(t.copy, t.poly);
          if (polyDistance(g, folded) < HEM_GLUED_CLEAR) return g;
        }
        return null;
      };
      let found: { f: V2[]; b0: number; b1: number } | null = null;
      for (const h of [TAB_H, 0.8 * TAB_H, 0.62 * TAB_H, 0.48 * TAB_H]) {
        if (h < TAB_MIN_DEPTH) break;
        let x0 = 0, x1 = L;
        for (let it = 0; it < 24 && !found; it++) {
          const f = strip(h, x0, x1), xs = f.filter((p) => p[1] === 0).map((p) => p[0]);
          if (f.length < 3 || xs.length < 2) break;
          const b0 = Math.min(...xs), b1 = Math.max(...xs);
          if (b1 - b0 < TAB_MIN_BASE || Math.max(...f.map((p) => p[1])) < TAB_MIN_DEPTH || Math.abs(area(f)) < TAB_MIN_AREA) break;
          // an end that falls in the mouth of an in-cut moves past it
          const atA = mouths.find(([p, q]) => b0 > p && b0 < q), atB = mouths.find(([p, q]) => b1 > p && b1 < q);
          if (atA) { x0 = atA[1]; continue; }
          if (atB) { x1 = atB[0]; continue; }
          const bad = offender(f.map((p) => fromF([p[0], -p[1]])), f.map(fromF));
          if (!bad) { found = { f, b0, b1 }; break; }
          // shave the end nearer the offender
          const cx = bad.reduce((sum, p) => sum + toF(p)[0], 0) / bad.length, step = Math.max(1.5, 0.05 * L);
          if (cx < (b0 + b1) / 2) x0 = b0 + step; else x1 = b1 - step;
        }
        if (found) break;
      }
      if (!found) continue;
      const frame = found.f.map((p) => [p[0], -p[1]] as V2).reverse();                         // the reflection, counter-clockwise again
      hems.push({ seam: cp.seam, face: F, copy: cp, poly: frame.map(fromF), P0: fromF([found.b0, 0]), P1: fromF([found.b1, 0]) });
      hemFrame.set(cp, { toF, fromF, b0: found.b0, b1: found.b1, poly: frame });
    }
  }

  // ---- the lines ----
  const lines: Line[] = [];
  let mountain = 0, valley = 0;
  const drawn = new Set<string>();
  T.forEach((f, t) => {
    for (let k = 0; k < 3; k++) {
      const key = ekey(f[k], f[(k + 1) % 3]);
      if (seamSet.has(key) || drawn.has(key)) continue;
      drawn.add(key);
      const kind = model.kinds.get(key)!;
      if (kind === 'mountain') mountain++; else valley++;
      lines.push({ a: tris[t][k], b: tris[t][(k + 1) % 3], kind, width: CREASE_LW, edge: [f[k], f[(k + 1) % 3]] });
    }
  });
  for (const cp of copies) {
    const tab = tabOf.get(cp);
    if (!tab) {
      // the whole copy, or what the mouths of the slits in this face leave of it: cut, or along a folded ledge its fold
      const L = dist(cp.A, cp.B), at = (p: V2): number => ((p[0] - cp.A[0]) * (cp.B[0] - cp.A[0]) + (p[1] - cp.A[1]) * (cp.B[1] - cp.A[1])) / L;
      const hem = hemFrame.get(cp);
      const point = (x: number): V2 => [cp.A[0] + (x / L) * (cp.B[0] - cp.A[0]), cp.A[1] + (x / L) * (cp.B[1] - cp.A[1])];
      const keep = (p: V2, q: V2): void => {
        const x0 = at(p), x1 = at(q);
        if (!hem) { lines.push({ a: p, b: q, kind: 'cut', width: CUT_LW }); return; }
        const parts: [number, number, boolean][] = [[x0, Math.min(x1, hem.b0), false], [Math.max(x0, hem.b0), Math.min(x1, hem.b1), true], [Math.max(x0, hem.b1), x1, false]];
        for (const [a, b, fold] of parts) {
          if (b - a <= 1e-9) continue;
          const pa = a === x0 ? p : point(a), pb = b === x1 ? q : point(b);
          lines.push(fold ? { a: pa, b: pb, kind: 'mountain', width: CREASE_LW, hem: true } : { a: pa, b: pb, kind: 'cut', width: CUT_LW });
        }
      };
      let from = cp.A;
      for (const [g0, g1] of (gapsOf.get(cp) ?? []).map(([p, q]) => (at(p) <= at(q) ? [p, q] : [q, p])).sort((g, h) => at(g[0]) - at(h[0]))) {
        if (at(g0) - at(from) > 1e-9) keep(from, g0);
        from = g1;
      }
      if (L - at(from) > 1e-9) keep(from, cp.B);
      if (hem) {
        // the ledge's outline but its fold, and the in-cuts of the face run on through the fold into the ledge
        hem.poly.forEach((p, i) => {
          const q = hem.poly[(i + 1) % hem.poly.length];
          if (p[1] !== 0 || q[1] !== 0) lines.push({ a: hem.fromF(p), b: hem.fromF(q), kind: 'cut', width: TAB_LW });
        });
        for (const { paths } of incutsOf.get(cp) ?? []) for (const path of paths) {
          const mirrored = path.map((p) => { const f = hem.toF(p); return [f[0], -f[1]] as V2; });
          for (let k = 0; k + 1 < mirrored.length; k++) {
            const seg = clipSegment(mirrored[k], mirrored[k + 1], hem.poly);
            if (seg && dist(seg[0], seg[1]) > 1e-9) lines.push({ a: hem.fromF(seg[0]), b: hem.fromF(seg[1]), kind: 'cut', width: CUT_LW });
          }
        }
      }
      continue;
    }
    if (dist(cp.A, tab.P0) > 0.15) lines.push({ a: cp.A, b: tab.P0, kind: 'cut', width: CUT_LW });
    if (dist(tab.P1, cp.B) > 0.15) lines.push({ a: tab.P1, b: cp.B, kind: 'cut', width: CUT_LW });
    lines.push({ a: tab.P0, b: tab.P1, kind: model.kinds.get(cp.seam)!, width: CREASE_LW, edge: cp.edge });
    // the tab's outline from P1 round to P0, or what its slits make of it
    for (const path of cutOf.get(tab) ?? [[...tab.poly.slice(1), tab.poly[0]]]) {
      for (let k = 0; k + 1 < path.length; k++) lines.push({ a: path[k], b: path[k + 1], kind: 'cut', width: TAB_LW });
    }
  }
  for (const path of faceCuts) for (let k = 0; k + 1 < path.length; k++) lines.push({ a: path[k], b: path[k + 1], kind: 'cut', width: CUT_LW });
  // a seam's two copies carry the same letter, just inside their faces
  const letters = copies.map((cp) => {
    const mid: V2 = [(cp.A[0] + cp.B[0]) / 2, (cp.A[1] + cp.B[1]) / 2];
    const L = dist(cp.A, cp.B), inw: V2 = [-(cp.B[1] - cp.A[1]) / L, (cp.B[0] - cp.A[0]) / L];
    const size = Math.max(2.2, Math.min(3.2, 0.12 * L));
    return { text: cp.letter, at: [mid[0] + inw[0] * (size + 0.6), mid[1] + inw[1] * (size + 0.6)] as V2, size };
  });
  // faces that overlap on the page
  const overlaps: [number, number][] = [];
  for (let i = 0; i < tris.length; i++) for (let j = i + 1; j < tris.length; j++) if (overlapArea(tris[i], tris[j]) > 1e-3) overlaps.push([i, j]);

  return {
    paper, W: PW, H: PH, page, scale: s, turn: fit.deg, toPage, tris, folds, adjacency, copies, tabs, hems, missingTabs, lines, letters, overlaps,
    printedSide: model.printedOutside ? 'outside' : 'inside', creases: { mountain, valley }, seams: seamKeys.length,
  };
}

// ======================================================================================
// the reader's moves
// ======================================================================================

/**
 * Can `face` be moved? It needs a seam to cross, and the sheet must not come apart without it:
 * the other faces have to stay joined to each other by folds.
 */
export function movable(sheet: Sheet, face: number): boolean {
  if (!sheet.copies.some((c) => c.face === face)) return false;
  const n = sheet.tris.length, start = face === 0 ? 1 : 0;
  const seen = new Set([face, start]), stack = [start];
  while (stack.length) for (const g of sheet.adjacency[stack.pop()!]) if (!seen.has(g)) { seen.add(g); stack.push(g); }
  return seen.size === n;
}

/** The seams of `face` on the page, nearest to `at` (mm on the page) first. */
export function seamsOf(sheet: Sheet, face: number, at?: V2): Copy[] {
  const own = sheet.copies.filter((c) => c.face === face);
  return at ? own.sort((p, q) => pointSeg(at, p.A, p.B) - pointSeg(at, q.A, q.B)) : own;
}

/**
 * Move `face` across its copy `copy` of a seam onto the seam's other copy: translate it by the
 * period that takes one copy to the other. The folds it hung on become seams, and the face
 * carries their tabs: if it lands on the tab of the seam it crossed it takes that one over, if
 * not (the face had that tab itself) it brings its own along. Its other tabs stay with it. A
 * face that hung on two folds leaves two seams and carries a tab on each.
 */
export function moveFace(model: CutoutModel, arr: Arrangement, sheet: Sheet, face: number, copy: Copy): Arrangement {
  const T = model.triang.triangles;
  const other = sheet.copies.find((c) => c.seam === copy.seam && c.face !== face)!;
  // the translation, in the development's units: one end of this copy onto the same vertex of the other
  const faces = placed(model, arr);
  const [u] = copy.edge;
  const here = faces[face][T[face].indexOf(u)], there = faces[other.face][T[other.face].indexOf(u)];
  const offset = arr.offset.map((o, f) => (f === face ? [o[0] + there[0] - here[0], o[1] + there[1] - here[1]] as V2 : o));
  // the folds the face hung on
  const f = T[face];
  const seamKeys = new Set(sheet.copies.map((c) => c.seam));
  const hung = [0, 1, 2].map((k) => ekey(f[k], f[(k + 1) % 3])).filter((k) => !seamKeys.has(k));
  const tabFace = new Map(arr.tabFace);
  tabFace.delete(copy.seam);
  for (const k of hung) tabFace.set(k, face);
  // seams that the move closed (the face landed against another one) need no tab
  const next: Arrangement = { offset, tabFace };
  const nextFaces = placed(model, next);
  for (const k of [...tabFace.keys()]) if (joined(model, nextFaces, k)) tabFace.delete(k);
  return next;
}

/** Move the tab of `seam` to the seam's other copy. */
export function flipTab(model: CutoutModel, arr: Arrangement, seam: string): Arrangement {
  const [f1, f2] = model.edgeFaces.get(seam)!;
  const now = arr.tabFace.get(seam);
  const tabFace = new Map(arr.tabFace);
  tabFace.set(seam, now === f1 ? f2 : f1);
  return { offset: arr.offset, tabFace };
}

// ======================================================================================
// the PDF
// ======================================================================================

export function sheetPdf(sheet: Sheet, info: CutoutInfo): Uint8Array {
  const pdf = new Page(sheet.W, sheet.H);
  const cols = info.faceColours;
  if (cols) sheet.tris.forEach((tri, t) => { const c = cols[t]; if (c) pdf.fill(tri, c); });
  // a glue tab is grey. A slide-in tab lies on the face across its seam, so with colours it takes that face's
  for (const t of sheet.tabs) {
    const c = (t.pieces && cols?.[t.copy.mateFace]) || TAB_FC;
    for (const piece of t.pieces ?? [t.poly]) {
      pdf.fill(piece, c);
      // the thirds of a slide-in tab meet edge to edge below its slits: a thin line of their colour closes the hairline between them
      if (t.pieces) piece.forEach((p, i) => pdf.line(p, piece[(i + 1) % piece.length], c, 0.3, null));
    }
  }
  for (const h of sheet.hems) pdf.fill(h.poly, HEM_FC);
  for (const l of sheet.lines) {
    if (l.kind === 'cut') pdf.line(l.a, l.b, CUT_C, l.width, null);
    else pdf.line(l.a, l.b, l.kind === 'mountain' ? MOUNTAIN_C : VALLEY_C, l.width, l.kind === 'mountain' ? MOUNTAIN_DASH : VALLEY_DASH);
  }
  const text = info.text ?? true, letters = text && !cols;
  if (letters) for (const l of sheet.letters) pdf.text(l.text, l.at, l.size, LETTER_C, 'center-middle');
  if (text) {
    const top = sheet.H - MARGIN;
    pdf.text(info.title, [MARGIN, top - 4.5], 4.6, CUT_C, 'left');
    pdf.text(info.subtitle, [MARGIN, top - 10], 3.0, [0.3, 0.3, 0.3], 'left');
    const edge = letters ? 'the edge with the same letter' : 'the edge it matches';
    const note = (sheet.tabs.some((t) => t.pieces)
      ? `Print at 100%. Cut along the solid lines, the tabs and all slits included, and fold. Slide each tab into ${edge}, slit into slit: it goes over and under the face in turn. `
      : `Print at 100%. Cut along the solid lines, tabs included, fold, and glue each tab behind ${edge}. `)
      + (sheet.hems.length ? 'First fold each dark grey ledge flat behind its face. ' : '')
      + `Mountain and valley are seen from the printed side, which ends up on the ${sheet.printedSide} of the torus.`;
    pdf.text(note, [MARGIN, top - 15], 2.4, [0.35, 0.35, 0.35], 'left', sheet.W - 2 * MARGIN);
    const lx = sheet.W - MARGIN - 52;
    ([[MOUNTAIN_C, MOUNTAIN_DASH, 'mountain fold'], [VALLEY_C, VALLEY_DASH, 'valley fold'], [CUT_C, null, 'cut']] as const).forEach(([col, dash, label], i) => {
      const y = top - 3.5 - i * 4.2;
      pdf.line([lx, y], [lx + 14, y], col, dash ? CREASE_LW : CUT_LW, dash ? [...dash] : null);
      pdf.text(label, [lx + 17, y], 2.8, [0.2, 0.2, 0.2], 'left-middle');
    });
  }
  return pdf.bytes(info.title);
}

/** The sheet of the panel's net as it is, as PDF bytes (no rearranging). */
/**
 * The same sheet printed on the other side of the paper: the page reflected in its vertical
 * centre line, and every mountain a valley and back. Folding the mirrored sheet the way its
 * creases now say rebuilds the SAME torus, not its mirror image, with the ink on the other
 * side of the paper — the move the print sheets make to put the printed side outside. Face
 * numbers, seam keys and letters are untouched, so an `Arrangement` and anything else read off
 * a sheet still applies to the mirrored one; only the geometry on the page has moved.
 */
export function mirrorSheet(sheet: Sheet): Sheet {
  const m = (p: V2): V2 => [sheet.W - p[0], p[1]];
  const flipKind = (k: Line['kind']): Line['kind'] => (k === 'mountain' ? 'valley' : k === 'valley' ? 'mountain' : 'cut');
  // A then B keeps the face on its left, and the mate stays counter-clockwise, by swapping A and B
  const flipCopy = (c: Copy): Copy => ({ ...c, A: m(c.B), B: m(c.A), mate: [m(c.mate[1]), m(c.mate[0]), m(c.mate[2])] });
  return {
    ...sheet,
    toPage: (p: V2): V2 => m(sheet.toPage(p)),
    tris: sheet.tris.map((t) => [m(t[0]), m(t[1]), m(t[2])] as [V2, V2, V2]),
    copies: sheet.copies.map(flipCopy),
    tabs: sheet.tabs.map((t) => ({
      ...t, poly: t.poly.map(m), P0: m(t.P1), P1: m(t.P0), copy: flipCopy(t.copy),
      ...(t.pieces ? { pieces: t.pieces.map((piece) => piece.map(m)).reverse() } : {}),
    })),
    hems: sheet.hems.map((h) => ({ ...h, poly: h.poly.map(m).reverse(), P0: m(h.P1), P1: m(h.P0), copy: flipCopy(h.copy) })),
    // a folded ledge goes behind its face on either side of the paper: its fold stays a mountain
    lines: sheet.lines.map((l) => ({ ...l, a: m(l.a), b: m(l.b), kind: l.hem ? l.kind : flipKind(l.kind) })),
    letters: sheet.letters.map((l) => ({ ...l, at: m(l.at) })),
    printedSide: sheet.printedSide === 'outside' ? 'inside' : 'outside',
    creases: { mountain: sheet.creases.valley, valley: sheet.creases.mountain },
  };
}

export function cutoutPdf(triang: Triangulation, positions: ArrayLike<number>, info: CutoutInfo,
                          printedSide: 'outside' | 'inside' = 'outside'): { bytes: Uint8Array; sheet: Sheet } {
  const model = cutoutModel(triang, positions);
  const laid = layoutSheet(model, initialArrangement(model));
  const sheet = laid.printedSide === printedSide ? laid : mirrorSheet(laid);
  return { bytes: sheetPdf(sheet, info), sheet };
}

// ======================================================================================
// the SVG
// ======================================================================================

/**
 * A page of line segments as an SVG at true size (one unit of the viewBox is a millimetre), with the page's y turned
 * to point down. It holds the lines and nothing else: no fills, no text, no letters, and every line drawn alike, solid
 * black at the width of a cut line with round ends. What a line is survives in the grouping alone: one <g> per entry
 * of `groups`, with the entry's name as its id.
 */
export function linesSvg(W: number, H: number, groups: readonly (readonly [string, readonly { readonly a: V2; readonly b: V2 }[]])[]): string {
  const n = (x: number): string => String(Number(x.toFixed(3)));
  const body = groups.filter(([, segs]) => segs.length).map(([id, segs]) => `<g id="${id}">\n`
    + segs.map((l) => `<line x1="${n(l.a[0])}" y1="${n(H - l.a[1])}" x2="${n(l.b[0])}" y2="${n(H - l.b[1])}"/>`).join('\n') + '\n</g>').join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" `
    + `fill="none" stroke="#000" stroke-width="${n(CUT_LW * 25.4 / 72)}" stroke-linecap="round">\n${body}\n</svg>\n`;
}

/** The lines of the sheet as an SVG (`linesSvg`): the cuts, tabs included, and the folds, all drawn as cuts. */
export function sheetSvg(sheet: Sheet): string {
  const of = (kind: Line['kind']): Line[] => sheet.lines.filter((l) => l.kind === kind);
  return linesSvg(sheet.W, sheet.H, [['cut', of('cut')], ['mountain', of('mountain')], ['valley', of('valley')]]);
}

// ---- a one-page PDF with lines, fills and Helvetica text, in mm ----
export class Page {
  private ops: string[] = [];
  private readonly W: number;
  private readonly H: number;
  constructor(W: number, H: number) { this.W = W; this.H = H; }
  private static pt(mm: number): string { return (mm * 72 / 25.4).toFixed(3); }
  line(a: V2, b: V2, rgb: Rgb, widthPt: number, dashPt: readonly number[] | null): void {
    this.ops.push(`${rgb.map((x) => x.toFixed(4)).join(' ')} RG ${widthPt.toFixed(3)} w 1 J 1 j `
      + `[${(dashPt ?? []).map((x) => x.toFixed(3)).join(' ')}] 0 d `
      + `${Page.pt(a[0])} ${Page.pt(a[1])} m ${Page.pt(b[0])} ${Page.pt(b[1])} l S`);
  }
  fill(poly: readonly V2[], rgb: Rgb): void {
    this.ops.push(`${rgb.map((x) => x.toFixed(4)).join(' ')} rg ${poly.map((p, i) => `${Page.pt(p[0])} ${Page.pt(p[1])} ${i ? 'l' : 'm'}`).join(' ')} h f`);
  }
  /** Text in Helvetica, `size` the font size in mm; wrapped at `wrap` mm if given (by an estimate of the width). */
  text(str: string, at: V2, size: number, rgb: Rgb, align: 'left' | 'left-middle' | 'center-middle', wrap?: number): void {
    const clean = str.replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1');
    const em = 0.5 * size;                                          // a rough average width of a Helvetica character
    const rows: string[] = [];
    if (wrap) {
      let row = '';
      for (const word of clean.split(' ')) {
        if (row && (row.length + 1 + word.length) * em > wrap) { rows.push(row); row = word; } else row = row ? `${row} ${word}` : word;
      }
      if (row) rows.push(row);
    } else rows.push(clean);
    rows.forEach((r, i) => {
      let x = at[0], y = at[1] - i * size * 1.3;
      if (align !== 'left') y -= size * 0.35;
      if (align === 'center-middle') x -= (r.length * em) / 2;
      this.ops.push(`BT /F1 ${Page.pt(size)} Tf ${rgb.map((v) => v.toFixed(4)).join(' ')} rg ${Page.pt(x)} ${Page.pt(y)} Td (${r}) Tj ET`);
    });
  }
  bytes(title: string): Uint8Array {
    const content = this.ops.join('\n');
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${Page.pt(this.W)} ${Page.pt(this.H)}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      `<< /Title (${title.replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1')}) /Producer (low-vertex-flat-tori torus-moduli) >>`,
    ];
    let out = '%PDF-1.4\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new TextEncoder().encode(out);
  }
}
