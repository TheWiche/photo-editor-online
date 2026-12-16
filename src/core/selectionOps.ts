/**
 * Operaciones del editor que combinan selección + documento: seleccionar todo, invertir,
 * plumar, expandir/contraer, copiar a capa nueva, borrar, y conversión de la selección
 * (coordenadas de documento) a coordenadas locales de una capa.
 */
import type { Layer } from './contracts';
import { layerSize, createCanvas, ctx2d, compositor, type AnyCanvas } from './render';
import {
  commitSelection, featherSel, getPreviousSelection, getSelection, getSelectionData, growSel, invertSel, selAll,
  selBounds, setSelection, clearSelection, type SelData,
} from './selection';
import { useEditor } from './store';

const st = () => useEditor.getState();

/** Matriz capa(local) → documento. */
export function layerMatrix(layer: Layer): DOMMatrix {
  const { w, h } = layerSize(layer);
  return new DOMMatrix()
    .translate(layer.x + w / 2, layer.y + h / 2)
    .rotate(layer.rotation)
    .scale(layer.scaleX || 1, layer.scaleY || 1)
    .translate(-w / 2, -h / 2);
}

/** Selección actual en coordenadas locales de la capa (lienzo w×h con alfa) o null. */
export function selectionForLayer(layer: Layer, bmp: ImageBitmap | null = getSelection()): AnyCanvas | null {
  if (!bmp) return null;
  const doc = st().doc;
  if (!doc) return null;
  const { w, h } = layerSize(layer);
  const c = createCanvas(w, h);
  const x = ctx2d(c);
  const m = layerMatrix(layer).inverse();
  x.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  x.imageSmoothingEnabled = true;
  x.drawImage(bmp, 0, 0, doc.width, doc.height);
  return c;
}

/** Alfa (0..255) de la selección en coordenadas de la capa. */
export function selectionAlphaForLayer(layer: Layer): Uint8ClampedArray | null {
  const c = selectionForLayer(layer);
  if (!c) return null;
  const d = ctx2d(c, { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  const a = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0, j = 3; i < a.length; i++, j += 4) a[i] = d[j];
  return a;
}

export function docSelection(): SelData | null {
  const doc = st().doc;
  return doc ? getSelectionData(doc.width, doc.height) : null;
}

export const hasSelection = () => !!getSelection();

export function selectAll() {
  const d = st().doc;
  if (d) void commitSelection(selAll(d.width, d.height), 'Seleccionar todo');
}
export const deselect = () => clearSelection();
export function reselect() {
  const p = getPreviousSelection();
  const d = st().doc;
  if (p && d && p.width === d.width && p.height === d.height) setSelection(p);
}
export function invertSelection() {
  const s = docSelection();
  const d = st().doc;
  if (!d) return;
  void commitSelection(s ? invertSel(s) : selAll(d.width, d.height), 'Invertir selección');
}
export function featherSelection(radius: number) {
  const s = docSelection();
  if (s) void commitSelection(featherSel(s, radius), `Plumar ${radius} px`);
}
export function growSelection(px: number) {
  const s = docSelection();
  if (s) void commitSelection(growSel(s, px), px > 0 ? `Expandir ${px} px` : `Contraer ${-px} px`);
}

/** Copia los píxeles seleccionados de la capa activa a una capa nueva (Ctrl+J con selección). */
export async function copySelectionToLayer(cut = false): Promise<boolean> {
  const s = st();
  const layer = s.doc?.layers.find((l) => l.id === s.doc?.activeLayerId);
  const bmp = getSelection();
  if (!layer || !bmp || layer.kind === 'adjustment') return false;
  const src = compositor.source(layer);
  if (!src) return false;
  const sel = selectionForLayer(layer, bmp)!;
  const c = createCanvas(src.w, src.h);
  const x = ctx2d(c, { willReadFrequently: true });
  x.drawImage(src.src, 0, 0);
  const mask = s.masks[layer.id];
  x.globalCompositeOperation = 'destination-in';
  if (mask) x.drawImage(mask, 0, 0, src.w, src.h);
  x.drawImage(sel, 0, 0);
  // Recorta al rectángulo que contiene la selección.
  const a = x.getImageData(0, 0, src.w, src.h).data;
  const alpha = new Uint8ClampedArray(src.w * src.h);
  for (let i = 0, j = 3; i < alpha.length; i++, j += 4) alpha[i] = a[j];
  const b = selBounds({ w: src.w, h: src.h, a: alpha });
  if (!b) return false;
  const out = createCanvas(b.w, b.h);
  ctx2d(out).drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  const piece = await createImageBitmap(out);
  const m = layerMatrix(layer);
  const center = m.transformPoint(new DOMPoint(b.x + b.w / 2, b.y + b.h / 2));
  if (cut) await deleteSelection('Cortar');
  st().addLayer({
    name: `${layer.name} (selección)`, kind: 'image', bitmap: piece,
    x: center.x - b.w / 2, y: center.y - b.h / 2, rotation: layer.rotation, scaleX: layer.scaleX, scaleY: layer.scaleY,
    adjustments: { ...layer.adjustments }, blend: layer.blend, opacity: layer.opacity,
  }, { label: cut ? 'Cortar a capa nueva' : 'Copiar a capa nueva' });
  return true;
}

/** Oculta (con la máscara de capa, no destructivo) lo seleccionado en la capa activa. */
export async function deleteSelection(label = 'Borrar selección'): Promise<boolean> {
  const s = st();
  const layer = s.doc?.layers.find((l) => l.id === s.doc?.activeLayerId);
  if (!layer || !getSelection()) return false;
  if (layer.locked) return false;
  const { w, h } = layerSize(layer);
  if (layer.kind === 'adjustment' && !layer.bitmap) return false;
  const sel = selectionForLayer(layer)!;
  const c = createCanvas(w, h);
  const x = ctx2d(c);
  const old = s.masks[layer.id];
  if (old) x.drawImage(old, 0, 0, w, h); else { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
  x.globalCompositeOperation = 'destination-out';
  x.drawImage(sel, 0, 0);
  st().setLayerMask(layer.id, await createImageBitmap(c), label);
  return true;
}
