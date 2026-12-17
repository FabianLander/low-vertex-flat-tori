/**
 * Pack the tori this demo shows into data/tori.bin + data/tori.json.
 *
 *   npx tsx demos/gallery-flat-moduli/build-data.mjs
 *
 * Sources (all already in the repo's public demos): demos/torus-moduli/data (embedded-t3…t7,
 * square-i-t7, hex-rho-t3) and data/curated (the wall collections of 2026/curated-moduli).
 * Every torus is re-measured here and kept only if flat (max cone deficit < 1e-9) and
 * embedded; near-duplicates in moduli space (|Δτ̂| < 2e-3, same type) are thinned out.
 * bin: Float64 × 24 per torus. json: [{ type, re, im, star? }] in the same order.
 */
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { byId } from '@core/triangulations/index.ts';
import { measure } from '@core/search/measure.ts';

const out = [];
const bins = [];
const sources = [
  ['demos/torus-moduli/data/square-i-t7.csv', 7, 'square'],
  ['demos/torus-moduli/data/hex-rho-t3.csv', 3, 'hexagonal'],
  ...[3, 4, 5, 6, 7].map((t) => [`demos/torus-moduli/data/embedded-t${t}.csv`, t]),
  ...readdirSync('data/curated').map((f) => [`data/curated/${f}`, Number(f.match(/t(\d)/)[1])]),
];
let dropped = 0, thinned = 0;
for (const [file, type, star] of sources) {
  const T = byId(`v8-${type}`);
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!/^[-0-9]/.test(line.trim())) continue;
    const p = Float64Array.from(line.split(',').slice(0, 24).map(Number));
    const m = measure(T, p);
    if (!(m.embedded && m.coneDeficit < 1e-9)) { dropped++; continue; }
    const [re, im] = m.tauHat;
    if (!star && out.some((o) => o.type === type && Math.hypot(Math.abs(o.re) - Math.abs(re), o.im - im) < 2e-3)) { thinned++; continue; }
    out.push({ type, re: +re.toFixed(9), im: +im.toFixed(9), ...(star ? { star } : {}) });
    bins.push(p);
  }
}
const buf = new Float64Array(bins.length * 24);
bins.forEach((p, i) => buf.set(p, 24 * i));
writeFileSync('demos/gallery-flat-moduli/data/tori.bin', Buffer.from(buf.buffer));
writeFileSync('demos/gallery-flat-moduli/data/tori.json', JSON.stringify(out));
const byType = {};
for (const o of out) byType[o.type] = (byType[o.type] ?? 0) + 1;
console.log(`kept ${out.length} (dropped ${dropped} not flat+embedded, thinned ${thinned})`, byType,
  'Im range', Math.min(...out.map((o) => o.im)).toFixed(3), Math.max(...out.map((o) => o.im)).toFixed(3));
