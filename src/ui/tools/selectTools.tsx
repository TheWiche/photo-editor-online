/** Herramientas de selección: rectángulo, elipse, lazo, lazo poligonal, varita mágica y selección rápida. */
import type { Point } from '../../core/defaults';
import { layerInDocSpace } from '../../core/geometry';
import { ctx2d } from '../../core/render';
import {
  combineSel, commitSelection, emptySel, featherSel, magicWand, quickSelectDab, restoreSelection, selEllipse, selPolygon,
  selRect, selToImageData, type SelData, type SelMode,
} from '../../core/selection';
import { docSelection } from '../../core/selectionOps';
import { useEditor } from '../../core/store';
import { registerTool, requestToolRedraw, type OverlayView, type ToolPointerContext } from '../../core/toolRegistry';
import { toolSettings, useToolSettings } from '../../core/toolSettings';
import { BrushControls, Check, OptRange, SelectionActions, SelModeControl, brushRadius } from './common';

const ANT = '#4f8cff';

function modeFor(ctx: ToolPointerContext): SelMode {
  if (ctx.shift && ctx.alt) return 'intersect';
  if (ctx.shift) return 'add';
  if (ctx.alt) return 'subtract';
  return toolSettings().selMode;
}

const clampP = (p: Point, w: number, h: number): Point => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) });

function finish(shape: SelData, mode: SelMode, label: string) {
  const f = toolSettings().selFeather;
  const s = f > 0 ? featherSel(shape, f) : shape;
  void commitSelection(combineSel(docSelection(), s, mode), label);
}

function dashed(g: CanvasRenderingContext2D, draw: () => void) {
  g.save();
  g.lineWidth = 1;
  g.strokeStyle = '#000';
  g.setLineDash([]);
  draw(); g.stroke();
  g.strokeStyle = '#fff';
  g.setLineDash([4, 4]);
  draw(); g.stroke();
  g.restore();
}

function ShapeOptions() {
  const feather = useToolSettings((s) => s.selFeather);
  const set = useToolSettings((s) => s.set);
  return (
    <>
      <SelModeControl />
      <OptRange label="Plumado" min={0} max={100} value={feather} unit="px" onChange={(selFeather) => set({ selFeather })}
        title="Borde suave para la próxima forma" />
      <SelectionActions />
    </>
  );
}

/* ------------------------------------------------- rectángulo y elipse */

let drag: { start: Point; cur: Point; mode: SelMode; screen0: Point } | null = null;

function shapeTool(kind: 'rect' | 'ellipse') {
  const rectOf = (a: Point, b: Point, square: boolean) => {
    let w = b.x - a.x, h = b.y - a.y;
    if (square) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
    return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), w: Math.abs(w), h: Math.abs(h) };
  };
  return registerTool({
    id: kind === 'rect' ? 'select-rect' : 'select-ellipse',
    label: kind === 'rect' ? 'Selección rectangular' : 'Selección elíptica',
    icon: kind === 'rect' ? 'selRect' : 'selEllipse',
    shortcut: kind === 'rect' ? 'M' : 'Shift+M',
    cursor: 'crosshair', group: 'select', order: kind === 'rect' ? 20 : 21,
    hint: kind === 'rect' ? 'Selecciona una zona rectangular para editar sólo ahí.' : 'Selecciona una zona ovalada o circular.',
    help: {
      what: `Delimita una zona ${kind === 'rect' ? 'rectangular' : 'elíptica'}. Mientras haya selección (hormigas marchando), los ajustes, filtros, pinceles y el borrado sólo afectan a esa zona.`,
      steps: ['Arrastra sobre la imagen para dibujar la forma.', 'Mayús: añadir · Alt: restar · Mayús+Alt: intersecar.', 'Mantén Ctrl mientras arrastras para una forma perfecta (cuadrado o círculo).', 'Ctrl+D deselecciona; Ctrl+Mayús+I invierte.'],
      tip: 'Un plumado de 10-30 px hace que los ajustes se fundan con el resto sin bordes visibles.',
    },
    Options: ShapeOptions,
    onPointerDown(ctx) {
      drag = { start: clampP(ctx.p, ctx.doc.width, ctx.doc.height), cur: ctx.p, mode: modeFor(ctx), screen0: ctx.screen };
    },
    onPointerMove(ctx) {
      if (!ctx.isDown || !drag) return;
      drag.cur = clampP(ctx.p, ctx.doc.width, ctx.doc.height);
      ctx.requestRedraw();
    },
    onPointerUp(ctx) {
      const d = drag; drag = null;
      if (!d) return;
      const moved = Math.hypot(ctx.screen.x - d.screen0.x, ctx.screen.y - d.screen0.y) > 3;
      if (!moved) { if (d.mode === 'new') void commitSelection(null, 'Deseleccionar'); return; }
      const r = rectOf(d.start, clampP(ctx.p, ctx.doc.width, ctx.doc.height), ctx.mod);
      if (r.w < 1 || r.h < 1) return;
      const { width: W, height: H } = ctx.doc;
      finish(kind === 'rect' ? selRect(W, H, r) : selEllipse(W, H, r), d.mode, kind === 'rect' ? 'Selección rectangular' : 'Selección elíptica');
    },
    onCancel() { drag = null; },
    drawOverlay(g, v) {
      if (!drag) return;
      const r = rectOf(drag.start, drag.cur, false);
      const a = v.toScreen({ x: r.x, y: r.y });
      const w = r.w * v.zoom, h = r.h * v.zoom;
      dashed(g, () => { g.beginPath(); if (kind === 'rect') g.rect(a.x + 0.5, a.y + 0.5, w, h); else g.ellipse(a.x + w / 2, a.y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); });
      sizeLabel(g, a.x + w, a.y + h, `${Math.round(r.w)} × ${Math.round(r.h)}`);
    },
  });
}

function sizeLabel(g: CanvasRenderingContext2D, x: number, y: number, text: string) {
  g.save();
  g.font = '600 11px Inter, system-ui, sans-serif';
  const tw = g.measureText(text).width + 10;
  g.fillStyle = 'rgba(10,11,14,.85)';
  g.fillRect(x + 6, y + 6, tw, 18);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, x + 11, y + 15);
  g.restore();
}

/* ------------------------------------------------------------- lazos */

let lasso: { pts: Point[]; mode: SelMode } | null = null;
let poly: { pts: Point[]; mode: SelMode } | null = null;
let hoverDoc: Point | null = null;

function drawPath(g: CanvasRenderingContext2D, v: OverlayView, pts: Point[], extra?: Point | null, close = false) {
  if (!pts.length) return;
  dashed(g, () => {
    g.beginPath();
    pts.forEach((p, i) => { const q = v.toScreen(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    if (extra) { const q = v.toScreen(extra); g.lineTo(q.x, q.y); }
    if (close) g.closePath();
  });
}

function closePoly() {
  const p = poly; poly = null;
  const d = useEditor.getState().doc;
  if (!p || !d) return;
  if (p.pts.length >= 3) finish(selPolygon(d.width, d.height, p.pts), p.mode, 'Lazo poligonal');
  requestToolRedraw();
}

function lassoTools() {
  registerTool({
    id: 'lasso', label: 'Lazo', icon: 'lasso', shortcut: 'L', cursor: 'crosshair', group: 'select', order: 22,
    hint: 'Selecciona a mano alzada dibujando el contorno.',
    help: {
      what: 'Dibuja libremente el contorno de la zona a seleccionar. Al soltar, la forma se cierra sola.',
      steps: ['Arrastra rodeando el objeto.', 'Suelta para cerrar la selección.', 'Mayús añade y Alt resta a la selección actual.'],
      tip: 'Para formas con lados rectos es más cómodo el lazo poligonal (Mayús+L).',
    },
    Options: ShapeOptions,
    onPointerDown(ctx) { lasso = { pts: [ctx.p], mode: modeFor(ctx) }; },
    onPointerMove(ctx) {
      if (!ctx.isDown || !lasso) return;
      const last = lasso.pts[lasso.pts.length - 1];
      if (Math.hypot(ctx.p.x - last.x, ctx.p.y - last.y) * ctx.zoom > 2) { lasso.pts.push(ctx.p); ctx.requestRedraw(); }
    },
    onPointerUp(ctx) {
      const l = lasso; lasso = null;
      if (!l) return;
      if (l.pts.length < 3) { if (l.mode === 'new') void commitSelection(null, 'Deseleccionar'); return; }
      finish(selPolygon(ctx.doc.width, ctx.doc.height, l.pts), l.mode, 'Lazo');
    },
    onCancel() { lasso = null; },
    drawOverlay(g, v) { if (lasso) drawPath(g, v, lasso.pts, null, false); },
  });

  registerTool({
    id: 'lasso-poly', label: 'Lazo poligonal', icon: 'polyLasso', shortcut: 'Shift+L', cursor: 'crosshair', group: 'select', order: 23,
    hint: 'Selecciona con lados rectos haciendo clic en cada vértice.',
    help: {
      what: 'Haz clic en cada esquina del objeto: los puntos se unen con líneas rectas. Ideal para edificios, pantallas o ventanas.',
      steps: ['Haz clic para añadir vértices.', 'Cierra con doble clic, con Intro o haciendo clic sobre el primer punto.', 'Retroceso borra el último punto; Esc cancela.'],
      tip: 'Mayús o Alt en el primer clic eligen añadir o restar.',
    },
    Options: ShapeOptions,
    onDeactivate() { poly = null; },
    onPointerDown(ctx) {
      if (!poly) { poly = { pts: [ctx.p], mode: modeFor(ctx) }; ctx.requestRedraw(); return; }
      const first = ctx.toScreen(poly.pts[0]);
      if (poly.pts.length >= 3 && Math.hypot(first.x - ctx.screen.x, first.y - ctx.screen.y) < 9) { closePoly(); return; }
      const last = poly.pts[poly.pts.length - 1];
      if (Math.hypot(ctx.p.x - last.x, ctx.p.y - last.y) * ctx.zoom > 3) poly.pts.push(ctx.p);
      ctx.requestRedraw();
    },
    onPointerMove(ctx) { hoverDoc = ctx.p; if (poly) ctx.requestRedraw(); },
    onDoubleClick() { closePoly(); },
    onKeyDown(e) {
      if (!poly) return false;
      if (e.key === 'Enter') { closePoly(); return true; }
      if (e.key === 'Escape') { poly = null; requestToolRedraw(); return true; }
      if (e.key === 'Backspace' || e.key === 'Delete') { poly.pts.pop(); if (!poly.pts.length) poly = null; requestToolRedraw(); return true; }
      return false;
    },
    onCancel() { poly = null; },
    drawOverlay(g, v) {
      if (!poly) return;
      drawPath(g, v, poly.pts, hoverDoc);
      const f = v.toScreen(poly.pts[0]);
      g.fillStyle = ANT; g.strokeStyle = '#fff';
      g.beginPath(); g.arc(f.x, f.y, 5, 0, Math.PI * 2); g.fill(); g.stroke();
    },
  });
}

/* ------------------------------------------- muestreo de color (varita) */

let sampleCache: { key: unknown; all: boolean; img: ImageData } | null = null;
function sampleImage(ctx: ToolPointerContext): ImageData | null {
  const all = toolSettings().sampleAll;
  const key = all ? ctx.doc : ctx.layer;
  if (sampleCache && sampleCache.key === key && sampleCache.all === all) return sampleCache.img;
  let img: ImageData | null = null;
  if (all) {
    const c = ctx.composite();
    if (c) img = ctx2d(c, { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  } else if (ctx.layer && ctx.layer.kind !== 'adjustment') {
    const c = layerInDocSpace(ctx.layer, ctx.doc.width, ctx.doc.height, useEditor.getState().masks[ctx.layer.id]);
    img = ctx2d(c, { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  }
  if (img) sampleCache = { key, all, img };
  return img;
}

function SmartOptions({ brush }: { brush?: boolean }) {
  const s = useToolSettings();
  return (
    <>
      <SelModeControl />
      {brush && <BrushControls hardness={false} />}
      <OptRange label="Tolerancia" min={0} max={128} value={s.tolerance} onChange={(tolerance) => s.set({ tolerance })}
        title="Cuánto puede diferir un color para entrar en la selección" />
      {!brush && <Check label="Contigua" checked={s.contiguous} onChange={(contiguous) => s.set({ contiguous })} title="Sólo zonas conectadas al punto del clic" />}
      <Check label="Todas las capas" checked={s.sampleAll} onChange={(sampleAll) => s.set({ sampleAll })} title="Muestrea lo que ves (todas las capas) o sólo la capa activa" />
      <SelectionActions />
    </>
  );
}

function smartTools() {
  registerTool({
    id: 'magic-wand', label: 'Varita mágica', icon: 'wand', shortcut: 'W', cursor: 'crosshair', group: 'smart', order: 30,
    hint: 'Selecciona con un clic las zonas de color parecido.',
    help: {
      what: 'Selecciona los píxeles con un color similar al del punto donde haces clic. Perfecta para cielos, fondos lisos o paredes.',
      steps: ['Haz clic sobre el color que quieres seleccionar.', 'Sube la tolerancia para abarcar más tonos, bájala para ser más preciso.', 'Desactiva «Contigua» para coger ese color en toda la imagen.'],
      tip: 'Mayús+clic añade otra zona; Alt+clic la resta.',
    },
    Options: () => <SmartOptions />,
    onPointerDown(ctx) {
      const img = sampleImage(ctx);
      if (!img) return;
      const s = toolSettings();
      const shape = magicWand(img, ctx.p.x, ctx.p.y, s.tolerance, s.contiguous);
      finish(shape, modeFor(ctx), 'Varita mágica');
    },
  });

  interface QS { sel: SelData; last: Point; subtract: boolean; img: ImageData; busy: boolean; dirty: boolean }
  let qs = null as QS | null;
  const publish = (cur: QS | null = qs) => {
    if (!cur) return;
    if (cur.busy) { cur.dirty = true; return; }
    cur.busy = true; cur.dirty = false;
    const data = { ...cur.sel, a: cur.sel.a.slice() };
    void createImageBitmap(selToImageData(data)).then((bmp) => {
      restoreSelection(bmp, data);
      cur.busy = false;
      if (cur.dirty) publish(cur);
    });
  };
  registerTool({
    id: 'quick-select', label: 'Selección rápida', icon: 'quickSelect', shortcut: 'Shift+W', group: 'smart', order: 31,
    cursor: 'none', brushRadius,
    hint: 'Pinta sobre un objeto y la selección crece hasta sus bordes.',
    help: {
      what: 'Pinta sobre el objeto: la selección se expande por los colores parecidos y se detiene en los bordes marcados.',
      steps: ['Pinta dentro del objeto que quieres seleccionar.', 'Repite para añadir más partes.', 'Mantén Alt mientras pintas para quitar zonas que sobran.'],
      tip: 'Usa un pincel grande para zonas amplias y uno pequeño ([ y ]) para los detalles.',
    },
    Options: () => <SmartOptions brush />,
    onPointerDown(ctx) {
      const img = sampleImage(ctx);
      if (!img) return;
      const base = docSelection();
      const sel = base ? { ...base, a: base.a.slice() } : emptySel(ctx.doc.width, ctx.doc.height);
      useEditor.getState().recordHistory('Selección rápida');
      qs = { sel, last: ctx.p, subtract: ctx.alt, img, busy: false, dirty: false };
      quickSelectDab(img, sel, ctx.p.x, ctx.p.y, brushRadius(), toolSettings().tolerance, ctx.alt);
      publish();
    },
    onPointerMove(ctx) {
      if (!ctx.isDown || !qs) return;
      const r = brushRadius();
      const d = Math.hypot(ctx.p.x - qs.last.x, ctx.p.y - qs.last.y);
      if (d < r * 0.4) return;
      const n = Math.ceil(d / (r * 0.4));
      for (let i = 1; i <= n; i++) {
        const p = { x: qs.last.x + ((ctx.p.x - qs.last.x) * i) / n, y: qs.last.y + ((ctx.p.y - qs.last.y) * i) / n };
        quickSelectDab(qs.img, qs.sel, p.x, p.y, r, toolSettings().tolerance, qs.subtract);
      }
      qs.last = ctx.p;
      publish();
    },
    onPointerUp() { publish(); qs = null; },
    onCancel() { qs = null; },
  });
}

shapeTool('rect');
shapeTool('ellipse');
lassoTools();
smartTools();
