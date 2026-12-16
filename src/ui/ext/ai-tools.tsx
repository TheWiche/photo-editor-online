/**
 * Herramientas de lienzo con IA: «Selección inteligente» (SlimSAM) y «Borrador mágico» (LaMa).
 * Se registran en el toolRegistry; no tocan Toolbar ni CanvasView.
 */
import { useState } from 'react';
import { registerTool, requestToolRedraw, type ToolPointerContext } from '../../core/toolRegistry';
import { commitSelection, getSelection, type SelData } from '../../core/selection';
import { useEditor } from '../../core/store';
import { useUI } from '../uiStore';
import { OptRange } from '../tools/common';
import { segmentFromPoints } from '../../ai/tools/segment';
import { eraseWithMask, eraseSelection } from '../../ai/tools/inpaint';
import { ensureInstalled } from '../../modules/useModule';
import type { UiExtension } from '../extensions';

const toast = (t: string, k: 'info' | 'success' | 'error' = 'info') => useUI.getState().toast(t, k);

/** Clic+puntos acumulados de la selección inteligente (en coordenadas del documento). */
let points: { x: number; y: number; label: 0 | 1 }[] = [];
let pointsLayer = '';
let working = false;

async function maskToSel(mask: ImageBitmap): Promise<SelData> {
  const c = new OffscreenCanvas(mask.width, mask.height);
  const g = c.getContext('2d')!;
  g.drawImage(mask, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const a = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return { w: c.width, h: c.height, a };
}

async function smartClick(ctx: ToolPointerContext) {
  if (working) return;
  const layer = ctx.layer;
  if (!layer || layer.kind !== 'image' || !layer.bitmap) { ctx.toast('Selecciona una capa de imagen en el panel Capas'); return; }
  if (!(await ensureInstalled('segment', { install: true }))) { ctx.toast('Falta el módulo «Selección inteligente».', 'error'); return; }
  if (pointsLayer !== layer.id || (!ctx.shift && !ctx.alt)) points = [];
  pointsLayer = layer.id;
  points.push({ x: ctx.p.x, y: ctx.p.y, label: ctx.alt ? 0 : 1 });
  working = true;
  useEditor.getState().setBusy('Seleccionando objeto…');
  try {
    const r = await segmentFromPoints(layer.bitmap, points, { doc: ctx.doc, layer, imageKey: `${layer.id}:${layer.bitmap.width}x${layer.bitmap.height}` });
    if (!r.bbox) { toast('No encontré un objeto ahí. Prueba otro punto.', 'error'); return; }
    await commitSelection(await maskToSel(r.mask), 'Selección inteligente');
    r.mask.close();
    toast(`Objeto seleccionado${r.score ? ` (confianza ${Math.round(r.score * 100)} %)` : ''}`, 'success');
  } catch (e) {
    toast(`No se pudo seleccionar: ${e instanceof Error ? e.message : e}`, 'error');
  } finally {
    working = false;
    useEditor.getState().setBusy(null);
    requestToolRedraw();
  }
}

registerTool({
  id: 'ai-select', label: 'Selección inteligente', icon: 'sparkles', shortcut: 'Shift+A', cursor: 'crosshair', group: 'ai', order: 70,
  hint: 'Haz clic sobre un objeto y la IA lo selecciona entero.',
  help: {
    what: 'Una red neuronal (SlimSAM) dibuja el contorno exacto del objeto sobre el que haces clic, sin que tengas que trazarlo.',
    steps: ['Haz clic sobre el objeto.', 'Shift+clic añade zonas que faltaron; Alt+clic excluye zonas sobrantes.', 'Después puedes copiarlo a una capa, borrarlo o aplicarle ajustes solo a él.'],
    tip: 'La primera vez analiza la imagen (unos segundos); los clics siguientes son casi instantáneos.',
  },
  onPointerDown: (ctx) => { void smartClick(ctx); },
  drawOverlay(g, view) {
    for (const p of points) {
      const s = view.toScreen(p);
      g.save(); g.beginPath(); g.arc(s.x, s.y, 6, 0, Math.PI * 2);
      g.fillStyle = p.label ? '#38d27a' : '#ff5a5a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.restore();
    }
  },
});

/* ------------------------------------------------------------- Borrador mágico */

let maskCanvas: OffscreenCanvas | null = null;
let last: { x: number; y: number } | null = null;
let erasing = false;

function ensureMask(w: number, h: number) {
  if (!maskCanvas || maskCanvas.width !== w || maskCanvas.height !== h) maskCanvas = new OffscreenCanvas(w, h);
  return maskCanvas;
}
const hasPaint = () => {
  if (!maskCanvas) return false;
  const d = maskCanvas.getContext('2d')!.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
  for (let i = 3; i < d.length; i += 16) if (d[i]) return true;
  return false;
};

async function runErase(source: 'paint' | 'selection') {
  if (erasing) return;
  const s = useEditor.getState();
  const doc = s.doc;
  const layer = doc?.layers.find((l) => l.id === doc.activeLayerId);
  if (!doc || !layer || layer.kind !== 'image' || !layer.bitmap) { toast('Selecciona una capa de imagen', 'error'); return; }
  if (layer.locked) { toast('La capa está bloqueada', 'error'); return; }
  if (!(await ensureInstalled('inpaint', { install: true }))) { toast('Falta el módulo «Borrador mágico».', 'error'); return; }
  erasing = true;
  s.setBusy('Borrando con IA… puede tardar un minuto');
  try {
    let out: ImageBitmap;
    if (source === 'selection') {
      const sel = getSelection();
      if (!sel) { toast('No hay selección activa', 'error'); return; }
      out = await eraseSelection(layer.bitmap, sel, doc, layer);
    } else {
      if (!maskCanvas || !hasPaint()) { toast('Pinta primero sobre lo que quieres borrar', 'error'); return; }
      const mask = await createImageBitmap(maskCanvas);
      out = await eraseWithMask(layer.bitmap, mask, { maskSpace: { doc, layer } });
      mask.close();
      maskCanvas.getContext('2d')!.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    }
    useEditor.getState().replaceLayerBitmap(layer.id, out, undefined, 'Borrador mágico');
    toast('Listo: objeto borrado. Puedes deshacer con Ctrl+Z.', 'success');
  } catch (e) {
    toast(`El borrador mágico falló: ${e instanceof Error ? e.message : e}`, 'error');
  } finally {
    erasing = false;
    useEditor.getState().setBusy(null);
    requestToolRedraw();
  }
}

function EraserOptions() {
  const size = useEditor((s) => s.brush.size);
  const setBrush = useEditor((s) => s.setBrush);
  const [, force] = useState(0);
  return (
    <>
      <OptRange label="Tamaño" min={4} max={300} value={size} unit="px" onChange={(v) => setBrush({ size: v })} title="Teclas [ y ]" />
      <button type="button" className="btn btn-primary" onClick={() => void runErase('paint')}>Borrar lo pintado</button>
      <button type="button" className="btn" onClick={() => void runErase('selection')}>Borrar selección</button>
      <button type="button" className="btn" onClick={() => { maskCanvas?.getContext('2d')!.clearRect(0, 0, maskCanvas.width, maskCanvas.height); requestToolRedraw(); force((n) => n + 1); }}>Limpiar</button>
    </>
  );
}

registerTool({
  id: 'ai-erase', label: 'Borrador mágico', icon: 'eraser', shortcut: 'Shift+E', cursor: 'crosshair', group: 'ai', order: 71,
  hint: 'Pinta sobre un objeto y la IA lo borra reconstruyendo el fondo.',
  help: {
    what: 'Con el modelo LaMa, la IA rellena el hueco imaginando cómo sería el fondo detrás del objeto.',
    steps: ['Pinta encima de lo que sobra (personas, cables, manchas).', 'Pulsa «Borrar lo pintado» (o Intro).', 'Espera: en CPU puede tardar hasta un minuto. Se puede deshacer.'],
    tip: 'Cubre un poco más allá del borde del objeto. Para objetos grandes, empieza con la Selección inteligente y usa «Borrar selección».',
  },
  Options: EraserOptions,
  brushRadius: () => useEditor.getState().brush.size / 2,
  onKeyDown(e) { if (e.key === 'Enter') { void runErase('paint'); return true; } return false; },
  onPointerDown(ctx) {
    const c = ensureMask(ctx.doc.width, ctx.doc.height);
    last = ctx.p;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ff3b5c'; g.beginPath(); g.arc(ctx.p.x, ctx.p.y, useEditor.getState().brush.size / 2, 0, Math.PI * 2); g.fill();
    ctx.requestRedraw();
  },
  onPointerMove(ctx) {
    if (!ctx.isDown || !maskCanvas || !last) return;
    const g = maskCanvas.getContext('2d')!;
    g.strokeStyle = '#ff3b5c'; g.lineCap = 'round'; g.lineWidth = useEditor.getState().brush.size;
    g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(ctx.p.x, ctx.p.y); g.stroke();
    last = ctx.p;
    ctx.requestRedraw();
  },
  onPointerUp() { last = null; },
  drawOverlay(g, view) {
    if (!maskCanvas) return;
    const a = view.toScreen({ x: 0, y: 0 }), b = view.toScreen({ x: maskCanvas.width, y: maskCanvas.height });
    g.save(); g.globalAlpha = 0.55; g.drawImage(maskCanvas, a.x, a.y, b.x - a.x, b.y - a.y);
  },
});

export default {} satisfies UiExtension;
