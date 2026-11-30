/**
 * cutoutEditor — the step between the info panel's button and the PDF: the sheet is shown as it
 * will print, and the reader may rearrange it before opening the PDF.
 *
 *   click a triangle   it moves across its seam nearest the click onto the seam's other copy
 *                      (a translation by a period of the torus). It can move if the rest of the
 *                      sheet stays in one piece without it. The folds it hung on become seams and
 *                      the triangle carries their tabs: it takes over the tab it lands on, or
 *                      brings its own along (see `moveFace` in ./cutout.ts).
 *   click a tab        it moves to the other copy of its seam.
 *
 * Hovering shows where a triangle would go. Faces that overlap after a move are tinted red: the
 * sheet would not cut out in one piece. Undo and reset on top. At the bottom the paper (A3 unless
 * A4 is chosen), "open PDF", and "save SVG" if the caller takes one: the lines of the sheet alone
 * (`sheetSvg` in ./cutout.ts).
 *
 * A caller may open the editor on an arrangement of its own (`start`, which "reset" returns to
 * as well) and with the colours already on (`colours`); the default is the engine's development
 * with the colours off. The sheet carries no text unless "text" is ticked, and even then no
 * seam letters while the faces are coloured. With "slide-in tabs" the tabs are slit half way at
 * their thirds and so are the faces they slide into, and with colours each tab takes the colour
 * of that face (see ./cutout.ts). With "folded ledges" every edge without a tab gets a grey ledge
 * folded back flat behind its face, a 360° mountain fold that stiffens the edge; the in-cuts of
 * slide-in tabs run on through that fold into the ledge.
 *
 * Impure render boundary (DOM, canvas).
 */

import type { Triangulation } from '@core/topology/triangulation.ts';
import {
  cutoutModel, initialArrangement, layoutSheet, mirrorSheet, type Paper, movable, seamsOf, moveFace, flipTab, sheetPdf, sheetSvg, inside,
  CUT_C, MOUNTAIN_C, VALLEY_C, TAB_FC, HEM_FC, LETTER_C, MOUNTAIN_DASH, VALLEY_DASH,
  type Arrangement, type Sheet, type CutoutInfo, type CutoutModel, type V2, type Copy,
} from './cutout';

export interface CutoutEditorOptions {
  /** The arrangement to open with and to reset to, instead of the engine's development. */
  readonly start?: (model: CutoutModel) => Arrangement;
  /** Start with the face colours on (when the caller supplied some). */
  readonly colours?: boolean;
  /**
   * Takes the sheet's lines as an SVG (`sheetSvg`). The editor has a "save SVG" button when this is given. The SVG is
   * the sheet as shown, mirror and arrangement included, but never with colours or text, whatever is ticked.
   */
  readonly saveSvg?: (svg: string) => void;
}

const rgb = (c: readonly number[], a = 1): string => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const PT = 25.4 / 72;                                                   // millimetres per point

export function openCutoutEditor(triang: Triangulation, positions: ArrayLike<number>, info: CutoutInfo, openPdf: (bytes: Uint8Array) => void, opts: CutoutEditorOptions = {}): void {
  const model = cutoutModel(triang, positions);
  const first = opts.start ? opts.start(model) : initialArrangement(model);
  let arr: Arrangement = first;
  let sheet: Sheet;                                   // set once the mirror checkbox exists
  let paper: Paper = 'A3';
  const history: Arrangement[] = [];

  // ---- the overlay ----
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(244,243,238,0.98);display:flex;flex-direction:column;'
    + 'font:13px/1.45 ui-monospace,monospace;color:#101014';
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(0,0,0,0.1);background:#fff';
  const title = document.createElement('div');
  title.innerHTML = `<b>Arrange the cutout</b><br><span style="color:rgba(20,20,20,0.6);font-size:12px">${info.subtitle}</span>`;
  title.style.cssText = 'flex:1;min-width:220px';
  const button = (text: string, primary = false): HTMLButtonElement => {
    const b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'padding:6px 12px;font:12px ui-monospace,monospace;cursor:pointer;border-radius:6px;'
      + (primary ? 'border:none;background:#166534;color:#fff' : 'border:1px solid #166534;background:#fff;color:#166534');
    return b;
  };
  const undoBtn = button('undo'), resetBtn = button('reset'), pdfBtn = button('open PDF ↗', true), svgBtn = button('save SVG ↓'), closeBtn = button('close ✕');
  svgBtn.title = 'the lines of the sheet alone, all thin, black and solid: no colours, no text, no letters';
  // print on the other side of the paper, so the ink ends up on the outside of the folded torus;
  // on by default exactly when the coordinates would otherwise print the inside
  const mirrorWrap = document.createElement('label');
  mirrorWrap.style.cssText = 'display:flex;align-items:center;gap:5px;font:12px ui-monospace,monospace;cursor:pointer;user-select:none';
  mirrorWrap.title = 'print on the other side of the paper: the page is reflected and mountain and valley swap, so the same torus folds up with the ink on the other side';
  const mirrorBox = document.createElement('input');
  mirrorBox.type = 'checkbox';
  mirrorBox.checked = !model.printedOutside;
  mirrorWrap.append(mirrorBox, document.createTextNode('mirror'));
  // the face colours the caller supplied, off until asked for (unless `colours`); no checkbox when there are none
  const colourWrap = document.createElement('label');
  colourWrap.style.cssText = mirrorWrap.style.cssText;
  colourWrap.title = 'fill each face with the colour it has on screen';
  const colourBox = document.createElement('input');
  colourBox.type = 'checkbox';
  colourBox.checked = !!opts.colours && !!info.faceColours;
  colourWrap.append(colourBox, document.createTextNode('colours'));
  // the text on the sheet (header, instructions, legend, and without colours the seam letters), off until asked for
  const textWrap = document.createElement('label');
  textWrap.style.cssText = mirrorWrap.style.cssText;
  textWrap.title = 'print the title, the instructions, the legend, and (without colours) the letters of the seams';
  const textBox = document.createElement('input');
  textBox.type = 'checkbox';
  textBox.checked = false;
  textWrap.append(textBox, document.createTextNode('text'));
  // slide-in tabs in place of glue tabs: slit half way at their thirds, as the faces they slide into, and with colours in the colour of that face
  const slitWrap = document.createElement('label');
  slitWrap.style.cssText = mirrorWrap.style.cssText;
  slitWrap.title = 'tabs that need no glue: each is slit half way down at its thirds, the face across the seam is slit half way in at the same places, and the two slide into each other, slit into slit. The mouths of the slits are rounded. With colours, a tab takes the colour of the face it slides into';
  const slitBox = document.createElement('input');
  slitBox.type = 'checkbox';
  slitBox.checked = false;
  slitWrap.append(slitBox, document.createTextNode('slide-in tabs'));
  // a ledge on every edge without a tab, folded back flat behind its face to stiffen the edge
  const hemWrap = document.createElement('label');
  hemWrap.style.cssText = mirrorWrap.style.cssText;
  hemWrap.title = 'every edge without a tab gets a grey ledge, folded back flat behind its face (a 360° mountain fold) to stiffen the edge. With slide-in tabs the in-cuts run on through the fold into the ledge, so both layers are slit';
  const hemBox = document.createElement('input');
  hemBox.type = 'checkbox';
  hemBox.checked = false;
  hemWrap.append(hemBox, document.createTextNode('folded ledges'));
  bar.append(title, ...(info.faceColours ? [colourWrap] : []), slitWrap, hemWrap, textWrap, mirrorWrap, undoBtn, resetBtn, closeBtn);
  // the paper, A3 unless asked for A4, next to the buttons that make the sheet
  const paperWrap = document.createElement('label');
  paperWrap.style.cssText = 'display:flex;align-items:center;gap:6px;font:12px ui-monospace,monospace;color:#166534';
  paperWrap.title = 'the paper the sheet is laid out on and printed at 100%';
  const paperSel = document.createElement('select');
  paperSel.style.cssText = 'font:12px ui-monospace,monospace;padding:4px 6px;border:1px solid #166534;border-radius:6px;color:#166534;background:#fff';
  for (const name of ['A3', 'A4'] as const) paperSel.append(new Option(name, name, name === paper, name === paper));
  paperWrap.append('paper', paperSel);
  // the buttons that make the sheet sit at the bottom, where the bar of options above cannot crowd them out
  const foot = document.createElement('div');
  foot.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:10px;padding:10px 14px;border-top:1px solid rgba(0,0,0,0.1);background:#fff';
  pdfBtn.style.padding = '8px 18px';
  foot.append(paperWrap, ...(opts.saveSvg ? [svgBtn] : []), pdfBtn);

  // the sheet as it is shown and printed: the layout of the arrangement, mirrored or not. Face
  // numbers and seam keys survive the mirror, so picking, moving and flipping tabs are unaffected.
  // Without text the net is turned to fill the page. The angle is kept from one layout to the next unless another one
  // prints at least 3% larger, so the sheet does not spin with every move.
  let turn: number | undefined;
  const laid = (): Sheet => {
    const text = textBox.checked, slits = slitBox.checked, hems = hemBox.checked;
    let s = layoutSheet(model, arr, { text, slits, hems, paper });
    if (!text && turn !== undefined) { const kept = layoutSheet(model, arr, { text, turn, slits, hems, paper }); if (s.scale < 1.03 * kept.scale) s = kept; }
    turn = text ? undefined : s.turn;
    return mirrorBox.checked ? mirrorSheet(s) : s;
  };
  sheet = laid();
  const hint = document.createElement('div');
  hint.style.cssText = 'padding:6px 14px;font-size:12px;color:rgba(20,20,20,0.7)';
  hint.textContent = 'Click a triangle on the outline: it moves across its seam nearest the click to the other copy of that seam, and carries the tabs of the folds it leaves (it can move if the rest of the sheet stays in one piece). '
    + `Click a glue tab to move it to the other copy of its seam. Then open the PDF at the bottom${opts.saveSvg ? ', or save the lines alone as an SVG' : ''}.`;
  const status = document.createElement('div');
  status.style.cssText = 'padding:0 14px 6px;font-size:12px';
  const host = document.createElement('div');
  host.style.cssText = 'flex:1;min-height:0;position:relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
  host.append(canvas);
  root.append(bar, hint, status, host, foot);
  document.body.append(root);

  // ---- page ↔ canvas ----
  let k = 1, px0 = 0, py0 = 0, dpr = 1;
  const toPx = (p: V2): V2 => [px0 + k * p[0], py0 + k * (sheet.H - p[1])];
  const toMm = (x: number, y: number): V2 => [(x - px0) / k, sheet.H - (y - py0) / k];

  let hover: { kind: 'face'; face: number; copy: Copy | null } | { kind: 'tab'; seam: string } | null = null;

  function draw(): void {
    const rect = host.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    k = Math.min((rect.width - 32) / sheet.W, (rect.height - 32) / sheet.H);
    px0 = (rect.width - k * sheet.W) / 2; py0 = (rect.height - k * sheet.H) / 2;
    // the page
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#fff'; ctx.fillRect(px0, py0, k * sheet.W, k * sheet.H);
    ctx.restore();
    const poly = (pts: readonly V2[]): void => {
      ctx.beginPath();
      pts.forEach((p, i) => { const q = toPx(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.closePath();
    };
    // faces: overlapping ones red, the hovered movable one marked
    const bad = new Set(sheet.overlaps.flat());
    const cols = colourBox.checked ? info.faceColours : undefined;
    sheet.tris.forEach((tri, f) => {
      const c = cols?.[f];
      if (c) { poly(tri); ctx.fillStyle = rgb(c); ctx.fill(); }
      if (bad.has(f)) { poly(tri); ctx.fillStyle = 'rgba(220,38,38,0.22)'; ctx.fill(); }
      if (hover?.kind === 'face' && hover.face === f) { poly(tri); ctx.fillStyle = 'rgba(250,204,21,0.30)'; ctx.fill(); }
    });
    // tabs: a glue tab grey, a slide-in tab in its pieces and, with colours, in the colour of the face it slides onto
    for (const t of sheet.tabs) {
      const c = (t.pieces && cols?.[t.copy.mateFace]) || TAB_FC;
      for (const piece of t.pieces ?? [t.poly]) {
        poly(piece); ctx.fillStyle = ctx.strokeStyle = rgb(c); ctx.fill();
        if (t.pieces) { ctx.setLineDash([]); ctx.lineWidth = 1; ctx.stroke(); }   // closes the hairline between two thirds of a slide-in tab
      }
      if (hover?.kind === 'tab' && hover.seam === t.seam) { poly(t.poly); ctx.fillStyle = 'rgba(22,101,52,0.22)'; ctx.fill(); }
    }
    // folded ledges, grey whatever the colours
    for (const h of sheet.hems) { poly(h.poly); ctx.fillStyle = rgb(HEM_FC); ctx.fill(); }
    // lines, in the PDF's styles
    const px = (pt: number): number => Math.max(0.6, pt * PT * k);
    for (const l of sheet.lines) {
      const a = toPx(l.a), b = toPx(l.b);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.lineCap = 'round';
      ctx.lineWidth = px(l.width);
      if (l.kind === 'cut') { ctx.strokeStyle = rgb(CUT_C); ctx.setLineDash([]); }
      else { ctx.strokeStyle = rgb(l.kind === 'mountain' ? MOUNTAIN_C : VALLEY_C); ctx.setLineDash((l.kind === 'mountain' ? MOUNTAIN_DASH : VALLEY_DASH).map((d) => d * PT * k)); }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // letters (with the text, and only on bare faces)
    ctx.fillStyle = rgb(LETTER_C);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (textBox.checked && !cols) for (const l of sheet.letters) { const p = toPx(l.at); ctx.font = `${Math.max(8, l.size * k)}px Helvetica, Arial, sans-serif`; ctx.fillText(l.text, p[0], p[1]); }
    // the header of the page
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const head = (text: string, at: V2, size: number, color: string): void => { const p = toPx(at); ctx.font = `${Math.max(7, size * k)}px Helvetica, Arial, sans-serif`; ctx.fillStyle = color; ctx.fillText(text, p[0], p[1]); };
    if (textBox.checked) {
      head(info.title, [11, sheet.H - 15.5], 4.6, rgb(CUT_C));
      head(info.subtitle, [11, sheet.H - 21], 3.0, 'rgba(77,77,77,1)');
    }
    // where the hovered triangle would go
    if (hover?.kind === 'face' && hover.copy) {
      const h = hover, cp = hover.copy;
      const other = sheet.copies.find((c) => c.seam === cp.seam && c.face !== h.face)!;
      const [u] = cp.edge;
      const from = cp.A, to = other.edge[0] === u ? other.A : other.B;
      const d: V2 = [to[0] - from[0], to[1] - from[1]];
      const ghost = sheet.tris[h.face].map((p) => [p[0] + d[0], p[1] + d[1]] as V2);
      poly(ghost);
      ctx.fillStyle = 'rgba(22,101,52,0.10)'; ctx.fill();
      ctx.setLineDash([5, 4]); ctx.lineWidth = 1.4; ctx.strokeStyle = '#166534'; ctx.stroke(); ctx.setLineDash([]);
      // and the seam it goes across
      const a = toPx(cp.A), b = toPx(cp.B);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(22,101,52,0.55)'; ctx.stroke();
    }
    // the status line
    const parts = [`${sheet.paper} ${sheet.page}`, `${sheet.scale.toFixed(1)} mm per unit`, `${sheet.seams} seams`, `${sheet.tabs.length} tabs`,
      ...(hemBox.checked ? [`${sheet.hems.length} of ${sheet.copies.length - sheet.tabs.length} folded ledges`] : []),
      `${sheet.creases.mountain} mountain and ${sheet.creases.valley} valley folds`, `the printed side ends up ${sheet.printedSide}`];
    const warn: string[] = [];
    if (sheet.overlaps.length) warn.push(`${sheet.overlaps.length === 1 ? 'two faces overlap' : `${sheet.overlaps.length} pairs of faces overlap`}: the sheet would not cut out in one piece`);
    if (sheet.missingTabs.length) warn.push(`no tab fits on ${sheet.missingTabs.length === 1 ? 'one seam' : `${sheet.missingTabs.length} seams`} (${sheet.missingTabs.map((s) => sheet.copies.find((c) => c.seam === s)?.letter ?? s).join(', ')})`);
    status.innerHTML = parts.join(' · ') + (warn.length ? `<br><span style="color:#b91c1c">${warn.join(' · ')}</span>` : '');
    undoBtn.disabled = history.length === 0;
    undoBtn.style.opacity = history.length ? '1' : '0.4';
  }

  // ---- what is under the pointer ----
  function pick(e: PointerEvent): typeof hover {
    const r = canvas.getBoundingClientRect();
    const at = toMm(e.clientX - r.left, e.clientY - r.top);
    const tab = sheet.tabs.find((t) => inside(at, t.poly));
    if (tab) return { kind: 'tab', seam: tab.seam };
    const face = sheet.tris.findIndex((tri) => inside(at, tri));
    if (face < 0 || !movable(sheet, face)) return null;
    return { kind: 'face', face, copy: seamsOf(sheet, face, at)[0] ?? null };
  }
  function apply(next: Arrangement): void {
    history.push(arr);
    arr = next;
    sheet = laid();
    hover = null;
    draw();
  }
  canvas.addEventListener('pointermove', (e) => {
    const h = pick(e);
    const same = JSON.stringify(h) === JSON.stringify(hover);
    hover = h;
    canvas.style.cursor = h ? 'pointer' : 'default';
    if (!same) draw();
  });
  canvas.addEventListener('pointerleave', () => { hover = null; draw(); });
  canvas.addEventListener('click', (e) => {
    const h = pick(e as PointerEvent);
    if (!h) return;
    if (h.kind === 'tab') apply(flipTab(model, arr, h.seam));
    else if (h.copy) apply(moveFace(model, arr, sheet, h.face, h.copy));
  });
  undoBtn.onclick = () => { const prev = history.pop(); if (!prev) return; arr = prev; sheet = laid(); hover = null; draw(); };
  resetBtn.onclick = () => { if (arr === first) return; history.push(arr); arr = first; sheet = laid(); hover = null; draw(); };
  pdfBtn.onclick = () => openPdf(sheetPdf(sheet, { ...info, faceColours: colourBox.checked ? info.faceColours : undefined, text: textBox.checked }));
  svgBtn.onclick = () => opts.saveSvg?.(sheetSvg(sheet));
  textBox.onchange = () => { sheet = laid(); hover = null; draw(); };   // without text the net fills the page
  // keys go to the editor while it is open, not to the moduli plot underneath (capture, first)
  const close = (): void => { window.removeEventListener('resize', draw); window.removeEventListener('keydown', onKey, true); root.remove(); };
  const onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') close();
    else if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); undoBtn.click(); }
  };
  mirrorBox.onchange = () => { sheet = laid(); hover = null; draw(); };
  slitBox.onchange = () => { sheet = laid(); hover = null; draw(); };
  hemBox.onchange = () => { sheet = laid(); hover = null; draw(); };
  // on other paper the angle at which the net prints largest is looked for afresh
  paperSel.onchange = () => { paper = paperSel.value as Paper; turn = undefined; sheet = laid(); hover = null; draw(); };
  colourBox.onchange = () => draw();
  closeBtn.onclick = close;
  window.addEventListener('resize', draw);
  window.addEventListener('keydown', onKey, true);
  draw();
}
