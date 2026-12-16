/** Geometría: enderezar horizonte (rotación libre del lienzo) y corrección de perspectiva. */
import type { Point } from '../../core/defaults';
import { angleToLevel, applyPerspective, inscribedRect, quadSize, straightenDocument, warpQuad } from '../../core/geometry';
import { createCanvas, ctx2d, type AnyCanvas } from '../../core/render';
import { useEditor } from '../../core/store';
import { registerTool, requestToolRedraw, type OverlayView } from '../../core/toolRegistry';
import { toolSettings, useToolSettings } from '../../core/toolSettings';
import { Icon } from '../icons';
import { useUI } from '../uiStore';
import { Check, OptRange } from './common';

/* -------------------------------------------------------------- enderezar */

let guide: { a: Point; b: Point } | null = null;

function applyStraighten() {
  const { straightenAngle, straightenCrop, set } = toolSettings();
  if (!straightenAngle) return;
  straightenDocument(straightenAngle, straightenCrop);
  set({ straightenAngle: 0 });
  useUI.getState().toast('Imagen enderezada', 'success');
}

function StraightenOptions() {
  const angle = useToolSettings((s) => s.straightenAngle);
  const crop = useToolSettings((s) => s.straightenCrop);
  const set = useToolSettings((s) => s.set);
  return (
    <>
      <OptRange label="Ángulo" min={-45} max={45} step={0.1} value={angle} unit="°" onChange={(straightenAngle) => { set({ straightenAngle }); requestToolRedraw(); }} />
      <span className="num-field">
        <input type="number" step={0.1} min={-45} max={45} value={angle} aria-label="Ángulo exacto"
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) { set({ straightenAngle: Math.max(-45, Math.min(45, v)) }); requestToolRedraw(); } }} />
        <span className="num-suffix">°</span>
      </span>
      <Check label="Recortar bordes" checked={crop} onChange={(straightenCrop) => { set({ straightenCrop }); requestToolRedraw(); }}
        title="Recorta las esquinas vacías que aparecen al girar" />
      <button type="button" className="btn btn-primary btn-sm" disabled={!angle} onClick={applyStraighten}><Icon name="check" size={15} />Aplicar</button>
      <button type="button" className="btn btn-sm" disabled={!angle} onClick={() => { set({ straightenAngle: 0 }); requestToolRedraw(); }}>Restablecer</button>
    </>
  );
}

function drawRotated(g: CanvasRenderingContext2D, v: OverlayView, comp: AnyCanvas, deg: number) {
  const d = v.doc;
  const c = v.toScreen({ x: d.width / 2, y: d.height / 2 });
  g.save();
  g.beginPath();
  const o = v.toScreen({ x: 0, y: 0 });
  g.rect(o.x, o.y, d.width * v.zoom, d.height * v.zoom);
  g.clip();
  g.fillStyle = '#101116';
  g.fillRect(o.x, o.y, d.width * v.zoom, d.height * v.zoom);
  g.translate(c.x, c.y);
  g.rotate((deg * Math.PI) / 180);
  g.drawImage(comp, (-d.width / 2) * v.zoom, (-d.height / 2) * v.zoom, d.width * v.zoom, d.height * v.zoom);
  g.restore();
}

registerTool({
  id: 'straighten', label: 'Enderezar', icon: 'straighten', shortcut: 'Shift+C', group: 'crop', order: 41, cursor: 'crosshair',
  hint: 'Nivela el horizonte trazando una línea o eligiendo el ángulo.',
  help: {
    what: 'Gira todo el lienzo con precisión de décimas de grado y, si quieres, recorta las esquinas vacías. No destruye nada: sólo cambia la rotación de las capas.',
    steps: ['Arrastra una línea siguiendo el horizonte (o una pared vertical).', 'Revisa la vista previa y afina con el control de ángulo.', 'Pulsa «Aplicar» o Intro; Esc restablece.'],
    tip: 'La cuadrícula ayuda a comprobar que las líneas quedan rectas.',
  },
  Options: StraightenOptions,
  onDeactivate() { toolSettings().set({ straightenAngle: 0 }); guide = null; },
  onPointerDown(ctx) { guide = { a: ctx.p, b: ctx.p }; },
  onPointerMove(ctx) { if (ctx.isDown && guide) { guide.b = ctx.p; ctx.requestRedraw(); } },
  onPointerUp(ctx) {
    const g = guide; guide = null;
    if (!g) return;
    if (Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) * ctx.zoom < 8) { ctx.requestRedraw(); return; }
    const deg = Math.round(angleToLevel(g.a, g.b) * 10) / 10;
    toolSettings().set({ straightenAngle: Math.max(-45, Math.min(45, deg)) });
    ctx.requestRedraw();
  },
  onKeyDown(e) {
    if (e.key === 'Enter' && toolSettings().straightenAngle) { applyStraighten(); return true; }
    if (e.key === 'Escape') { toolSettings().set({ straightenAngle: 0 }); requestToolRedraw(); return true; }
    return false;
  },
  drawImage(g, v, comp) {
    const deg = toolSettings().straightenAngle;
    if (!deg) return false;
    drawRotated(g, v, comp, deg);
    return true;
  },
  drawOverlay(g, v) {
    const { straightenAngle: deg, straightenCrop: crop } = toolSettings();
    const d = v.doc;
    const r = crop ? inscribedRect(d.width, d.height, deg) : { x: 0, y: 0, w: d.width, h: d.height };
    const a = v.toScreen({ x: r.x, y: r.y });
    const w = r.w * v.zoom, h = r.h * v.zoom;
    g.save();
    if (deg && crop) {
      const o = v.toScreen({ x: 0, y: 0 });
      g.fillStyle = 'rgba(8,9,12,0.6)';
      g.beginPath(); g.rect(o.x, o.y, d.width * v.zoom, d.height * v.zoom); g.rect(a.x, a.y, w, h); g.fill('evenodd');
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(a.x, a.y, w, h);
    }
    // cuadrícula
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 1;
    g.beginPath();
    const n = 8;
    for (let i = 1; i < n; i++) {
      g.moveTo(a.x + (w * i) / n, a.y); g.lineTo(a.x + (w * i) / n, a.y + h);
      g.moveTo(a.x, a.y + (h * i) / n); g.lineTo(a.x + w, a.y + (h * i) / n);
    }
    g.stroke();
    if (guide) {
      const p = v.toScreen(guide.a), q = v.toScreen(guide.b);
      g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      g.strokeStyle = '#ffd34f'; g.lineWidth = 1.5; g.stroke();
      const deg2 = angleToLevel(guide.a, guide.b);
      g.font = '600 12px Inter, system-ui, sans-serif'; g.fillStyle = '#fff';
      g.fillText(`${(-deg2).toFixed(1)}°`, q.x + 10, q.y - 8);
    } else if (deg) {
      g.font = '600 12px Inter, system-ui, sans-serif';
      const label = `${deg > 0 ? '+' : ''}${deg.toFixed(1)}° · Intro para aplicar`;
      const tw = g.measureText(label).width + 14;
      g.fillStyle = 'rgba(20,21,26,0.9)';
      g.beginPath(); g.roundRect(a.x + w / 2 - tw / 2, a.y + 8, tw, 22, 6); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(label, a.x + w / 2, a.y + 19);
    }
    g.restore();
  },
});

/* ------------------------------------------------------------ perspectiva */

let dragIdx = -1;
let preview: { key: string; canvas: AnyCanvas } | null = null;

function quadOf(): Point[] {
  const s = toolSettings();
  const d = useEditor.getState().doc!;
  if (s.perspQuad) return s.perspQuad;
  const mx = d.width * 0.12, my = d.height * 0.12;
  const q = [{ x: mx, y: my }, { x: d.width - mx, y: my }, { x: d.width - mx, y: d.height - my }, { x: mx, y: d.height - my }];
  s.set({ perspQuad: q });
  return q;
}

function buildPreview(comp: AnyCanvas, q: Point[]): AnyCanvas {
  const key = JSON.stringify(q) + comp.width + 'x' + comp.height;
  if (preview?.key === key) return preview.canvas;
  const k = Math.min(1, 700 / Math.max(comp.width, comp.height));
  const small = createCanvas(comp.width * k, comp.height * k);
  ctx2d(small).drawImage(comp, 0, 0, small.width, small.height);
  const img = ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, small.width, small.height);
  const size = toolSettings().perspFit ? quadSize(q) : { w: comp.width, h: comp.height };
  const out = warpQuad(img, q.map((p) => ({ x: p.x * k, y: p.y * k })), size.w * k, size.h * k);
  const c = createCanvas(out.width, out.height);
  ctx2d(c).putImageData(out, 0, 0);
  preview = { key, canvas: c };
  return c;
}

async function applyPersp() {
  const ui = useUI.getState();
  try {
    await applyPerspective(quadOf(), toolSettings().perspFit);
    toolSettings().set({ perspQuad: null, perspPreview: false });
    ui.toast('Perspectiva corregida', 'success');
  } catch (e) { ui.toast((e as Error).message, 'error'); }
}

function PerspectiveOptions() {
  const fit = useToolSettings((s) => s.perspFit);
  const pv = useToolSettings((s) => s.perspPreview);
  const set = useToolSettings((s) => s.set);
  return (
    <>
      <span className="muted hide-sm">Arrastra las 4 esquinas sobre algo que debería ser rectangular.</span>
      <Check label="Vista previa" checked={pv} onChange={(perspPreview) => { set({ perspPreview }); requestToolRedraw(); }} />
      <Check label="Ajustar lienzo" checked={fit} onChange={(perspFit) => { set({ perspFit }); requestToolRedraw(); }}
        title="El lienzo adopta las proporciones del rectángulo corregido" />
      <button type="button" className="btn btn-primary btn-sm" onClick={() => { void applyPersp(); }}><Icon name="check" size={15} />Aplicar</button>
      <button type="button" className="btn btn-sm" onClick={() => { set({ perspQuad: null }); requestToolRedraw(); }}>Restablecer</button>
    </>
  );
}

registerTool({
  id: 'perspective', label: 'Corregir perspectiva', icon: 'perspective', shortcut: 'P', group: 'crop', order: 42, cursor: 'default',
  hint: 'Endereza fachadas, documentos o cuadros fotografiados en ángulo.',
  help: {
    what: 'Coloca las 4 esquinas sobre un objeto que en la realidad es rectangular (una hoja, un cuadro, una fachada) y la imagen se deforma para que lo sea.',
    steps: ['Arrastra cada esquina sobre la esquina real del objeto.', 'Activa «Vista previa» para comprobar el resultado.', 'Pulsa «Aplicar» o Intro (Esc restablece).'],
    tip: 'Con «Ajustar lienzo» el resultado sólo contiene el rectángulo corregido: perfecto para escanear documentos con el móvil.',
  },
  Options: PerspectiveOptions,
  onActivate() { preview = null; },
  onDeactivate() { toolSettings().set({ perspQuad: null, perspPreview: false }); dragIdx = -1; },
  onPointerDown(ctx) {
    const q = quadOf();
    dragIdx = q.findIndex((p) => { const s = ctx.toScreen(p); return Math.hypot(s.x - ctx.screen.x, s.y - ctx.screen.y) < 16; });
  },
  onPointerMove(ctx) {
    if (!ctx.isDown) {
      const q = quadOf();
      const near = q.some((p) => { const s = ctx.toScreen(p); return Math.hypot(s.x - ctx.screen.x, s.y - ctx.screen.y) < 16; });
      ctx.setCursor(near ? 'move' : 'default');
      return;
    }
    if (dragIdx < 0) return;
    const q = quadOf().slice();
    q[dragIdx] = { x: Math.max(0, Math.min(ctx.doc.width, ctx.p.x)), y: Math.max(0, Math.min(ctx.doc.height, ctx.p.y)) };
    toolSettings().set({ perspQuad: q });
    ctx.requestRedraw();
  },
  onPointerUp() { dragIdx = -1; requestToolRedraw(); },
  onKeyDown(e) {
    if (e.key === 'Enter') { void applyPersp(); return true; }
    if (e.key === 'Escape') { toolSettings().set({ perspQuad: null }); requestToolRedraw(); return true; }
    return false;
  },
  drawImage(g, v, comp) {
    if (!toolSettings().perspPreview || dragIdx >= 0) return false;
    const out = buildPreview(comp, quadOf());
    const d = v.doc;
    const o = v.toScreen({ x: 0, y: 0 });
    const W = d.width * v.zoom, H = d.height * v.zoom;
    const k = Math.min(W / out.width, H / out.height);
    g.fillStyle = '#101116'; g.fillRect(o.x, o.y, W, H);
    g.imageSmoothingQuality = 'high';
    g.drawImage(out, o.x + (W - out.width * k) / 2, o.y + (H - out.height * k) / 2, out.width * k, out.height * k);
    return true;
  },
  drawOverlay(g, v) {
    if (toolSettings().perspPreview && dragIdx < 0) return;
    const q = quadOf().map((p) => v.toScreen(p));
    const d = v.doc;
    const o = v.toScreen({ x: 0, y: 0 });
    g.save();
    g.fillStyle = 'rgba(8,9,12,0.5)';
    g.beginPath(); g.rect(o.x, o.y, d.width * v.zoom, d.height * v.zoom);
    q.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath();
    g.fill('evenodd');
    // rejilla interior (interpolación bilineal de las esquinas)
    const lerp = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath();
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const a = lerp(q[0], q[1], t), b = lerp(q[3], q[2], t), c = lerp(q[0], q[3], t), e = lerp(q[1], q[2], t);
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.moveTo(c.x, c.y); g.lineTo(e.x, e.y);
    }
    g.stroke();
    g.strokeStyle = '#4f8cff'; g.lineWidth = 2; g.beginPath();
    q.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
    q.forEach((p, i) => {
      g.fillStyle = i === dragIdx ? '#4f8cff' : '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1;
      g.beginPath(); g.arc(p.x, p.y, 7, 0, Math.PI * 2); g.fill(); g.stroke();
    });
    g.restore();
  },
});

