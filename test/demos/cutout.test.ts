import { describe, it, expect } from 'vitest';
import { byId } from '@core/triangulations';
import { paperFromRow } from '@core/configuration/csv';
import {
  cutoutModel, initialArrangement, layoutSheet, mirrorSheet, flipTab, sheetSvg, sheetPdf, inside, area, clipLeft, pointSeg, SLIT_PART, TAB_H,
  type Sheet, type Tab, type Copy, type V2,
} from '../../demos/torus-moduli/cutout';
import { domainModel, layoutDomain, domainSvg, FACE_CLEAR } from '../../demos/torus-moduli/domainCutout';

/**
 * The net cutout of torus-moduli on the first and the last row of every committed data file: the SVG of its lines
 * (and of the domain sheet's), the slide-in tabs, a tab cut back where it would end too near another one, and the
 * folded ledges on the edges without a tab.
 */
const files = import.meta.glob('../../demos/torus-moduli/data/*.csv', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const tori = Object.keys(files).sort().flatMap((path) => {
  const f = path.match(/([^/]+\.csv)$/)![1], T = byId('v8-' + Number(f.match(/t(\d)/)![1]));
  const rows = files[path].split('\n').map((l) => l.trim()).filter((l) => l && !/^[a-zA-Z]/.test(l));
  return [...new Set([0, rows.length - 1])].map((r) => ({ name: `${f} row ${r}`, T, positions: paperFromRow(T, rows[r].split(',').map(Number)).positions }));
});
const dist = (p: V2, q: V2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
const mid = (l: { a: V2; b: V2 }): V2 => [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2];

/** What an SVG of lines must be: svg, g and line elements, nothing between the tags, every line on the page. */
function expectLinesOnly(svg: string, W: number, H: number, groups: Record<string, number>): void {
  expect([...new Set([...svg.matchAll(/<([a-zA-Z]+)/g)].map((m) => m[1]))].sort()).toEqual(['g', 'line', 'svg'].filter((t) => t !== 'g' || Object.keys(groups).length));
  expect(svg.replace(/<[^>]*>/g, '').trim()).toBe('');
  expect(svg).not.toMatch(/fill="(?!none)|stroke-dasharray|<text|<title|<path|<polygon/);
  expect(svg).toContain(`viewBox="0 0 ${W} ${H}" fill="none" stroke="#000"`);
  const got = Object.fromEntries([...svg.matchAll(/<g id="([a-z]+)">\n((?:<line [^\n]*\n)*)<\/g>/g)].map((m) => [m[1], m[2].split('\n').length - 1]));
  expect(got).toEqual(groups);
  for (const m of svg.matchAll(/x[12]="([^"]+)"/g)) { expect(Number(m[1])).toBeGreaterThanOrEqual(0); expect(Number(m[1])).toBeLessThanOrEqual(W); }
  for (const m of svg.matchAll(/y[12]="([^"]+)"/g)) { expect(Number(m[1])).toBeGreaterThanOrEqual(0); expect(Number(m[1])).toBeLessThanOrEqual(H); }
}
const counted = (entries: [string, number][]): Record<string, number> => Object.fromEntries(entries.filter(([, n]) => n > 0));

describe('the lines of a cutout sheet as an SVG', () => {
  it('holds every line of the net sheet and nothing else, with glue tabs and slide-in tabs, mirrored or not', () => {
    for (const t of tori) {
      const model = cutoutModel(t.T, t.positions), arr = initialArrangement(model);
      for (const slits of [false, true]) for (const text of [false, true]) for (const mirror of [false, true]) for (const hems of [false, true]) {
        const laid = layoutSheet(model, arr, { text, slits, hems }), sheet = mirror ? mirrorSheet(laid) : laid;
        const n = (kind: string): number => sheet.lines.filter((l) => l.kind === kind).length;
        expectLinesOnly(sheetSvg(sheet), sheet.W, sheet.H, counted([['cut', n('cut')], ['mountain', n('mountain')], ['valley', n('valley')]]));
      }
    }
  });
  it('holds the cuts, the folds and the guides of the domain sheet and nothing else', () => {
    for (const t of tori) for (const side of ['outside', 'inside'] as const) for (const options of [{}, { gap: FACE_CLEAR, rounded: true, text: false }]) {
      const sheet = layoutDomain(domainModel(t.T, t.positions, side), [0.37, 0.61], options);
      const n = (kind: string): number => sheet.creases.filter((l) => l.kind === kind).length;
      expectLinesOnly(domainSvg(sheet), sheet.W, sheet.H, counted([['cut', sheet.cuts.length], ['mountain', n('mountain')], ['valley', n('valley')], ['guide', sheet.guides.length]]));
    }
  });
});

describe('slide-in tabs', () => {
  /** Where a point of the tab lies once the tab is on the face across its seam (as `glued` in layoutSheet). */
  const joined = (sheet: Sheet, t: Tab) => {
    const cp = t.copy, m = cp.mateFace, T = sheet.tris[m], f = sheet.copies.find((c) => c.seam === t.seam && c.face === m)!;
    // the mate's own copy of the edge runs the other way: its B is this copy's A
    const qa = f.B, qb = f.A;
    expect(T.some((p) => dist(p, qa) < 1e-9) && T.some((p) => dist(p, qb) < 1e-9)).toBe(true);
    const rot = Math.atan2(qb[1] - qa[1], qb[0] - qa[0]) - Math.atan2(cp.B[1] - cp.A[1], cp.B[0] - cp.A[0]), c = Math.cos(rot), s = Math.sin(rot);
    return (p: V2): V2 => [qa[0] + c * (p[0] - cp.A[0]) - s * (p[1] - cp.A[1]), qa[1] + s * (p[0] - cp.A[0]) + c * (p[1] - cp.A[1])];
  };
  it('are the glue tabs, slit: every slit of a tab meets a slit of the face it lies on, end to end', () => {
    let slitsSeen = 0;
    for (const t of tori) {
      const model = cutoutModel(t.T, t.positions), arr = initialArrangement(model);
      const glue = layoutSheet(model, arr, { text: false }), sheet = layoutSheet(model, arr, { text: false, slits: true });
      expect(sheet.tabs.map((x) => [x.seam, x.face, x.poly])).toEqual(glue.tabs.map((x) => [x.seam, x.face, x.poly]));
      expect(sheet.creases).toEqual(glue.creases);
      const key = (l: { a: V2; b: V2; kind: string }): string => [l.a, l.b].map((p) => p.map((x) => x.toFixed(6)).join(',')).sort().join('|') + l.kind;
      const old = new Set(glue.lines.map(key)), fresh = sheet.lines.filter((l) => !old.has(key(l)));
      expect(fresh.every((l) => l.kind === 'cut')).toBe(true);
      for (const tab of sheet.tabs) {
        const L = dist(tab.P0, tab.P1), u: V2 = [(tab.P1[0] - tab.P0[0]) / L, (tab.P1[1] - tab.P0[1]) / L];
        const x = (p: V2): number => (p[0] - tab.P0[0]) * u[0] + (p[1] - tab.P0[1]) * u[1], d = (p: V2): number => (p[0] - tab.P0[0]) * u[1] - (p[1] - tab.P0[1]) * u[0];
        const want = L >= 15 ? [L / 3, 2 * L / 3] : L >= 10 ? [L / 2] : [];
        expect(tab.pieces).toHaveLength(want.length + 1);
        const onFace = joined(sheet, tab);
        for (const at of want) {
          // the tab's slit: the new cut square to the base at this place, in the tab. Where the far edge is slanted the
          // slit starts on that edge itself, so it is the middle of the cut that is asked to lie in the tab.
          const mine = fresh.filter((l) => Math.abs(x(l.a) - at) < 1e-6 && Math.abs(x(l.b) - at) < 1e-6 && inside(mid(l), tab.poly));
          expect(mine).toHaveLength(1);
          const inner = d(mine[0].a) < d(mine[0].b) ? mine[0].a : mine[0].b, far = Math.max(...tab.poly.filter((p) => Math.abs(x(p) - at) < L).map(d));
          expect(d(inner)).toBeGreaterThan(0);
          expect(d(inner)).toBeLessThanOrEqual((1 - SLIT_PART) * far + 1e-9);
          // the face's slit ends at the very point the tab's slit ends at once the two are joined
          const end = onFace(inner);
          const theirs = fresh.filter((l) => !mine.includes(l) && (dist(l.a, end) < 1e-6 || dist(l.b, end) < 1e-6));
          expect(theirs.length).toBeGreaterThanOrEqual(1);
          expect(theirs.every((l) => inside(mid(l), sheet.tris[tab.copy.mateFace]))).toBe(true);
          slitsSeen++;
        }
      }
    }
    expect(slitsSeen).toBeGreaterThan(50);
  });
});

describe('a tab that would end too near another tab', () => {
  it('is cut back at that end, not replaced by a tab of half the seam', () => {
    // embedded-t6.csv row 0, the tab of 0-4 moved to its other copy: the tab of 0-5 then ends beside it
    const t = tori.find((x) => x.name === 'embedded-t6.csv row 0')!;
    const model = cutoutModel(t.T, t.positions), sheet = layoutSheet(model, flipTab(model, initialArrangement(model), '0-4'));
    const tab = sheet.tabs.find((x) => x.seam === '0-5')!;
    expect(dist(tab.P0, tab.P1) / dist(tab.copy.A, tab.copy.B)).toBeGreaterThan(0.85);
    expect(sheet.tabs).toHaveLength(sheet.seams);
  });
});

describe('folded ledges', () => {
  const ccw = (poly: readonly V2[]): V2[] => (area(poly) < 0 ? [...poly].reverse() : [...poly]);
  /** The area a polygon has inside a convex one. */
  const areaInside = (poly: readonly V2[], convex: readonly V2[]): number => {
    let out = ccw(poly);
    const Q = ccw(convex);
    for (let i = 0; i < Q.length && out.length; i++) out = clipLeft(out, Q[i], Q[(i + 1) % Q.length], 0);
    return out.length >= 3 ? Math.abs(area(out)) : 0;
  };
  /** The distance between two convex polygons, 0 if they overlap. */
  const apart = (P: readonly V2[], Q: readonly V2[]): number => (areaInside(P, Q) > 1e-9 ? 0
    : Math.min(...P.flatMap((p, i) => Q.map((q, j) => Math.min(pointSeg(p, Q[j], Q[(j + 1) % Q.length]), pointSeg(q, P[i], P[(i + 1) % P.length]))))));
  /** The reflection in the line of a copy: where a point of its ledge lies once the ledge is folded back. */
  const reflect = (cp: Copy) => (p: V2): V2 => {
    const L = dist(cp.A, cp.B), u: V2 = [(cp.B[0] - cp.A[0]) / L, (cp.B[1] - cp.A[1]) / L], dx = p[0] - cp.A[0], dy = p[1] - cp.A[1];
    const x = dx * u[0] + dy * u[1], y = -dx * u[1] + dy * u[0];
    return [cp.A[0] + x * u[0] + y * u[1], cp.A[1] + x * u[1] - y * u[0]];
  };
  /** Where a tab lies once its seam is closed: on the face across the seam (as `glued` in layoutSheet). */
  const onMate = (sheet: Sheet, t: Tab): V2[] => {
    const cp = t.copy, f = sheet.copies.find((c) => c.seam === t.seam && c.face === cp.mateFace)!, qa = f.B, qb = f.A;
    const rot = Math.atan2(qb[1] - qa[1], qb[0] - qa[0]) - Math.atan2(cp.B[1] - cp.A[1], cp.B[0] - cp.A[0]), c = Math.cos(rot), sn = Math.sin(rot);
    return t.poly.map((p) => [qa[0] + c * (p[0] - cp.A[0]) - sn * (p[1] - cp.A[1]), qa[1] + sn * (p[0] - cp.A[0]) + c * (p[1] - cp.A[1])] as V2);
  };
  const sheets = tori.flatMap((t) => {
    const model = cutoutModel(t.T, t.positions), arr = initialArrangement(model);
    return [false, true].map((slits) => ({
      where: `${t.name}${slits ? ', slide-in' : ''}`,
      plain: layoutSheet(model, arr, { text: false, slits }), sheet: layoutSheet(model, arr, { text: false, slits, hems: true }),
    }));
  });

  it('leave the tabs and the creases alone, and change nothing but the copies they stand on', () => {
    const key = (l: { a: V2; b: V2; kind: string }): string => [l.a, l.b].map((p) => p.map((x) => x.toFixed(6)).join(',')).sort().join('|') + l.kind;
    for (const { where, plain, sheet } of sheets) {
      expect(sheet.tabs, where).toEqual(plain.tabs);
      expect(sheet.creases, where).toEqual(plain.creases);
      const hemmed = (l: { a: V2; b: V2 }): boolean => sheet.hems.some((h) => pointSeg(l.a, h.copy.A, h.copy.B) < 1e-6 && pointSeg(l.b, h.copy.A, h.copy.B) < 1e-6);
      const now = new Set(sheet.lines.map(key));
      for (const l of plain.lines) if (!hemmed(l)) expect(now.has(key(l)), `${where}: a line went missing`).toBe(true);
    }
  });

  it('stand on copies without a tab, and on nearly all of them', () => {
    const wrong: string[] = [];
    const angle = (P: V2, Q: V2, R: V2): number => Math.abs(Math.atan2((Q[0] - P[0]) * (R[1] - P[1]) - (Q[1] - P[1]) * (R[0] - P[0]), (Q[0] - P[0]) * (R[0] - P[0]) + (Q[1] - P[1]) * (R[1] - P[1]))) * 180 / Math.PI;
    let hems = 0;
    for (const { where, sheet } of sheets) {
      for (const h of sheet.hems) if (sheet.tabs.some((t) => t.copy === h.copy)) wrong.push(`${where}: a ledge on the copy of ${h.seam} that carries the tab`);
      expect(new Set(sheet.hems.map((h) => h.copy)).size).toBe(sheet.hems.length);
      hems += sheet.hems.length;
      // There is room for a ledge on a copy of 15 mm or more whose face has 20° or more at both ends. The data has
      // needles of tori (moduli 26 i and 52 i) and seams of a few millimetres where there is none.
      for (const cp of sheet.copies) {
        if (sheet.tabs.some((t) => t.copy === cp) || sheet.hems.some((h) => h.copy === cp)) continue;
        const apex = sheet.tris[cp.face].find((p) => dist(p, cp.A) > 1e-9 && dist(p, cp.B) > 1e-9)!;
        if (dist(cp.A, cp.B) >= 15 && angle(cp.A, cp.B, apex) >= 20 && angle(cp.B, cp.A, apex) >= 20) wrong.push(`${where}: no ledge on the copy of ${cp.seam} (${dist(cp.A, cp.B).toFixed(1)} mm)`);
      }
    }
    expect(wrong).toEqual([]);
    expect(hems).toBeGreaterThan(100);
  });

  it('folded back, lie inside their own face, no deeper than a tab and 1.2 mm clear of its other creases', () => {
    const wrong: string[] = [];
    for (const { where, sheet } of sheets) for (const h of sheet.hems) {
      const folded = h.poly.map(reflect(h.copy)), face = sheet.tris[h.face], size = Math.abs(area(h.poly));
      if (Math.abs(areaInside(folded, face) - size) > 1e-6) wrong.push(`${where}: the ledge on ${h.seam} leaves its face once folded`);
      for (let k = 0; k < 3; k++) {
        const a = face[k], b = face[(k + 1) % 3];
        const own = pointSeg(a, h.copy.A, h.copy.B) < 1e-6 && pointSeg(b, h.copy.A, h.copy.B) < 1e-6;
        for (const p of folded) {
          if (own && pointSeg(p, a, b) > TAB_H + 1e-6) wrong.push(`${where}: the ledge on ${h.seam} is deeper than a tab`);
          if (!own && pointSeg(p, a, b) < 1.2 - 1e-6) wrong.push(`${where}: the ledge on ${h.seam} comes within ${pointSeg(p, a, b).toFixed(2)} mm of a crease`);
        }
      }
      if (Math.abs(areaInside(h.poly, face)) > 1e-6) wrong.push(`${where}: the ledge on ${h.seam} lies on its face on the sheet`);
    }
    expect(wrong).toEqual([]);
  });

  it('keep clear of the net, the tabs and each other on the sheet, and once folded of each other and of other seams\' tabs', () => {
    const wrong: string[] = [];
    for (const { where, sheet } of sheets) sheet.hems.forEach((h, i) => {
      sheet.tris.forEach((tri, k) => { if (k !== h.face && apart(h.poly, tri) < 0.5 - 1e-6) wrong.push(`${where}: the ledge on ${h.seam} near face ${k}`); });
      for (const t of sheet.tabs) if (apart(h.poly, t.poly) < 1 - 1e-6) wrong.push(`${where}: the ledge on ${h.seam} near the tab of ${t.seam}`);
      const folded = h.poly.map(reflect(h.copy));
      sheet.hems.forEach((o, j) => {
        if (j <= i) return;
        if (apart(h.poly, o.poly) < 1 - 1e-6) wrong.push(`${where}: the ledges on ${h.seam} and ${o.seam} meet on the sheet`);
        if (o.face === h.face && areaInside(folded, o.poly.map(reflect(o.copy))) > 1e-6) wrong.push(`${where}: the ledges on ${h.seam} and ${o.seam} overlap once folded`);
      });
      for (const t of sheet.tabs) if (t.copy.mateFace === h.face && t.seam !== h.seam && apart(folded, onMate(sheet, t)) < 0.5 - 1e-6) wrong.push(`${where}: the ledge on ${h.seam} meets the tab of ${t.seam} behind its face`);
    });
    expect(wrong).toEqual([]);
  });

  it('fold along their copy as mountains, on the mirrored sheet too, where the copy is otherwise cut', () => {
    for (const { where, sheet } of sheets) {
      const mirrored = mirrorSheet(sheet);
      expect(mirrored.lines.filter((l) => l.hem).every((l) => l.kind === 'mountain'), where).toBe(true);
      expect(mirrored.creases).toEqual({ mountain: sheet.creases.valley, valley: sheet.creases.mountain });
      for (const h of sheet.hems) {
        const folds = sheet.lines.filter((l) => l.hem && pointSeg(l.a, h.P0, h.P1) < 1e-6 && pointSeg(l.b, h.P0, h.P1) < 1e-6);
        expect(folds.every((l) => l.kind === 'mountain' && l.width > 1), where).toBe(true);
        // the fold covers the ledge's stretch of the copy but for the mouths of the in-cuts
        const length = folds.reduce((sum, l) => sum + dist(l.a, l.b), 0), L = dist(h.P0, h.P1);
        expect(length, where).toBeLessThanOrEqual(L + 1e-6);
        expect(length, where).toBeGreaterThan(L - 8);
        // and no cut runs along it
        expect(sheet.lines.some((l) => l.kind === 'cut' && pointSeg(l.a, h.P0, h.P1) < 1e-6 && pointSeg(l.b, h.P0, h.P1) < 1e-6 && dist(l.a, l.b) > 1e-6), where).toBe(false);
      }
      expect(sheet.lines.filter((l) => l.hem).length, where).toBeGreaterThanOrEqual(sheet.hems.length);
    }
  });

  it('with slide-in tabs, carry the reflection of every in-cut of their face, so both layers are slit alike', () => {
    let through = 0;
    const wrong: string[] = [];
    const key = (a: V2, b: V2): string => [a, b].map((p) => p.map((x) => x.toFixed(5)).join(',')).sort().join('|');
    for (const { where, plain, sheet } of sheets) {
      const cuts = new Set(sheet.lines.filter((l) => l.kind === 'cut').map((l) => key(l.a, l.b)));
      const fresh = sheet.lines.filter((l) => l.kind === 'cut' && !plain.lines.some((o) => key(o.a, o.b) === key(l.a, l.b)));
      for (const h of sheet.hems) {
        const r = reflect(h.copy);
        // the cuts inside the ledge, its outline aside: each is the reflection of a cut in the face
        for (const l of fresh) {
          if (!inside(mid(l), h.poly) || h.poly.some((p, i) => pointSeg(mid(l), p, h.poly[(i + 1) % h.poly.length]) < 1e-6)) continue;
          through++;
          if (!cuts.has(key(r(l.a), r(l.b)))) wrong.push(`${where}: a cut in the ledge on ${h.seam} that the face does not have`);
          if (!inside(mid({ a: r(l.a), b: r(l.b) }), sheet.tris[h.face])) wrong.push(`${where}: a cut in the ledge on ${h.seam} reflects off the face`);
        }
        // and each cut of the face that starts on the ledge's stretch of the copy runs on into the ledge
        for (const l of plain.lines) {
          if (l.kind !== 'cut' || !inside(mid(l), sheet.tris[h.face]) || sheet.tris[h.face].some((p, i, tri) => pointSeg(mid(l), p, tri[(i + 1) % 3]) < 1e-6)) continue;
          const reflected = { a: r(l.a), b: r(l.b) };
          if (areaInside([reflected.a, reflected.b, mid(reflected)], h.poly) === 0 && inside(mid(reflected), h.poly) && !cuts.has(key(reflected.a, reflected.b))) wrong.push(`${where}: an in-cut of ${h.seam} stops at the fold`);
        }
      }
      if (!sheet.tabs.some((t) => t.pieces)) expect(fresh.filter((l) => sheet.hems.some((h) => inside(mid(l), h.poly) && !h.poly.some((p, i) => pointSeg(mid(l), p, h.poly[(i + 1) % h.poly.length]) < 1e-6))), where).toEqual([]);
    }
    expect(wrong).toEqual([]);
    expect(through).toBeGreaterThan(200);
  });
});

describe('A3', () => {
  it('lays both sheets out on 297 × 420 mm, at least √2 times as large as on A4, the PDF at that size', () => {
    for (const t of tori) {
      const model = cutoutModel(t.T, t.positions), arr = initialArrangement(model);
      for (const text of [false, true]) {
        const a4 = layoutSheet(model, arr, { text, hems: true }), a3 = layoutSheet(model, arr, { text, hems: true, paper: 'A3' });
        expect(a4.paper).toBe('A4');
        expect(a3.paper).toBe('A3');
        expect([a3.W, a3.H].sort((p, q) => p - q)).toEqual([297, 420]);
        // √2 for the paper alone. The margins and the header are fixed millimetres (up to 61 of them across the page), so
        // A3 gains more where they take a large share of A4: at most on a landscape page, (297 - 61) / (210 - 61) = 1.584,
        // which the domain sheet with its header (38 + 11 + 2 × 6 mm) attains
        expect(a3.scale / a4.scale).toBeGreaterThan(Math.SQRT2 - 0.01);
        expect(a3.scale / a4.scale).toBeLessThanOrEqual((297 - 61) / (210 - 61) + 1e-12);
        for (const p of [...a3.tris.flat(), ...a3.tabs.flatMap((x) => x.poly), ...a3.hems.flatMap((x) => x.poly)]) {
          expect(p[0]).toBeGreaterThan(0); expect(p[0]).toBeLessThan(a3.W);
          expect(p[1]).toBeGreaterThan(0); expect(p[1]).toBeLessThan(a3.H);
        }
        const pdf = new TextDecoder().decode(sheetPdf(a3, { title: 't', subtitle: 's', text }));
        expect(pdf).toContain(`/MediaBox [0 0 ${(a3.W * 72 / 25.4).toFixed(3)} ${(a3.H * 72 / 25.4).toFixed(3)}]`);
      }
      for (const text of [false, true]) {
        const dm = domainModel(t.T, t.positions), a4 = layoutDomain(dm, [0.37, 0.61], { text }), a3 = layoutDomain(dm, [0.37, 0.61], { text, paper: 'A3' });
        expect(a3.paper).toBe('A3');
        expect([a3.W, a3.H].sort((p, q) => p - q)).toEqual([297, 420]);
        // √2 for the paper alone. The margins and the header are fixed millimetres (up to 61 of them across the page), so
        // A3 gains more where they take a large share of A4: at most on a landscape page, (297 - 61) / (210 - 61) = 1.584,
        // which the domain sheet with its header (38 + 11 + 2 × 6 mm) attains
        expect(a3.scale / a4.scale).toBeGreaterThan(Math.SQRT2 - 0.01);
        expect(a3.scale / a4.scale).toBeLessThanOrEqual((297 - 61) / (210 - 61) + 1e-12);
        for (const p of a3.outline) { expect(p[0]).toBeGreaterThan(0); expect(p[0]).toBeLessThan(a3.W); expect(p[1]).toBeGreaterThan(0); expect(p[1]).toBeLessThan(a3.H); }
      }
    }
  });
});
