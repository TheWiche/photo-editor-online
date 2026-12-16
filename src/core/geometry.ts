/**
 * Geometría del documento: enderezar (rotación libre del lienzo con recorte automático)
 * y corrección de perspectiva (homografía de 4 esquinas).
 */
import type { DocumentState, Layer } from './contracts';
import { compositor, createCanvas, ctx2d, layerCenter, layerSize, type AnyCanvas } from './render';
import { restoreSelection } from './selection';
import { layerMatrix } from './selectionOps';
import { useEditor } from './store';
import type { Point, Rect } from './defaults';

const normDeg = (d: number) => { let r = ((d + 180) % 360 + 360) % 360 - 180; if (r === -180) r = 180; return r; };

/** Mayor rectángulo con la proporción W:H, centrado, que cabe dentro de W×H girado `deg`. */
export function inscribedRect(W: number, H: number, deg: number): Rect {
  const t = Math.abs((deg * Math.PI) / 180);
  const c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
  const k = Math.min(W / (W * c + H * s), H / (W * s + H * c));
  const w = W * k, h = H * k;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/** Ángulo (grados) que deja horizontal (o vertical, si está más cerca) la línea a→b. */
export function angleToLevel(a: Point, b: Point): number {
  let deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  // normaliza a la horizontal/vertical más cercana
  while (deg > 45) deg -= 90;
  while (deg < -45) deg += 90;
  return -deg;
}

/** Gira todo el documento `deg` alrededor de su centro (no destructivo: cambia la rotación de las capas). */
export function straightenDocument(deg: number, crop: boolean) {
  const s = useEditor.getState();
  const d = s.doc;
  if (!d || !deg) return;
  const cx = d.width / 2, cy = d.height / 2;
  const r = (deg * Math.PI) / 180, co = Math.cos(r), si = Math.sin(r);
  const rect = crop ? inscribedRect(d.width, d.height, deg) : { x: 0, y: 0, w: d.width, h: d.height };
  const ox = Math.round(rect.x), oy = Math.round(rect.y);
  const layers = d.layers.map((l) => {
    const { w, h } = layerSize(l);
    const c = layerCenter(l);
    const nx = cx + (c.x - cx) * co - (c.y - cy) * si, ny = cy + (c.x - cx) * si + (c.y - cy) * co;
    return { ...l, x: nx - w / 2 - ox, y: ny - h / 2 - oy, rotation: normDeg(l.rotation + deg) };
  });
  const doc: DocumentState = { ...d, layers, width: Math.round(rect.w), height: Math.round(rect.h) };
  s.applyState(`Enderezar ${deg.toFixed(1)}°`, { doc });
  restoreSelection(null);
  s.fitToScreen();
}

/* ------------------------------------------------------------ perspectiva */

/** Homografía 3×3 (h33 = 1) que lleva src[i] → dst[i]. */
export function homography(src: Point[], dst: Point[]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const div = A[c][c] || 1e-12;
    for (let k = c; k < 9; k++) A[c][k] /= div;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row) => row[8]), 1];
}

export function applyH(H: number[], p: Point): Point {
  const z = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / z, y: (H[3] * p.x + H[4] * p.y + H[5]) / z };
}

/** Tamaño de salida estimado a partir del cuadrilátero (tl, tr, br, bl). */
export function quadSize(q: Point[]): { w: number; h: number } {
  const len = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  return { w: Math.max(len(q[0], q[1]), len(q[3], q[2])), h: Math.max(len(q[0], q[3]), len(q[1], q[2])) };
}

/** Rectifica el cuadrilátero `quad` de `src` a un lienzo w×h (muestreo bilineal). */
export function warpQuad(src: ImageData, quad: Point[], w: number, h: number): ImageData {
  const W = Math.max(1, Math.round(w)), Hh = Math.max(1, Math.round(h));
  const H = homography([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: Hh }, { x: 0, y: Hh }], quad);
  const out = new ImageData(W, Hh);
  const o = out.data, s = src.data, sw = src.width, sh = src.height;
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const z = H[6] * px + H[7] * py + H[8];
      const u = (H[0] * px + H[1] * py + H[2]) / z - 0.5, v = (H[3] * px + H[4] * py + H[5]) / z - 0.5;
      if (u < -1 || v < -1 || u > sw || v > sh) continue;
      const i = Math.max(0, Math.min(sw - 2, Math.floor(u))), j = Math.max(0, Math.min(sh - 2, Math.floor(v)));
      const fx = Math.min(1, Math.max(0, u - i)), fy = Math.min(1, Math.max(0, v - j));
      const a = (j * sw + i) * 4, b = a + 4, c = a + sw * 4, d = c + 4;
      const q = (y * W + x) * 4;
      for (let k = 0; k < 4; k++) o[q + k] = (s[a + k] * (1 - fx) + s[b + k] * fx) * (1 - fy) + (s[c + k] * (1 - fx) + s[d + k] * fx) * fy;
    }
  }
  return out;
}

/** Capa activa dibujada en coordenadas de documento (sin ajustes, con su máscara). */
export function layerInDocSpace(layer: Layer, docW: number, docH: number, mask?: ImageBitmap, scale = 1): AnyCanvas {
  const c = createCanvas(docW * scale, docH * scale);
  const x = ctx2d(c, { willReadFrequently: true });
  const src = compositor.source(layer);
  if (!src) return c;
  let img: CanvasImageSource = src.src;
  if (mask) {
    const m = createCanvas(src.w, src.h);
    const mx = ctx2d(m);
    mx.drawImage(src.src, 0, 0);
    mx.globalCompositeOperation = 'destination-in';
    mx.drawImage(mask, 0, 0, src.w, src.h);
    img = m;
  }
  const M = layerMatrix(layer);
  x.setTransform(new DOMMatrix().scale(scale).multiply(M));
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0);
  return c;
}

/**
 * Corrige la perspectiva de la capa activa: el cuadrilátero (tl, tr, br, bl, en px de documento)
 * pasa a ser un rectángulo. Con `fitCanvas` el lienzo adopta el tamaño corregido.
 */
export async function applyPerspective(quad: Point[], fitCanvas: boolean) {
  const s = useEditor.getState();
  const d = s.doc;
  const layer = d?.layers.find((l) => l.id === d.activeLayerId);
  if (!d || !layer || layer.kind !== 'image' || !layer.bitmap) throw new Error('Selecciona una capa de imagen');
  const flat = layerInDocSpace(layer, d.width, d.height, s.masks[layer.id]);
  const img = ctx2d(flat, { willReadFrequently: true }).getImageData(0, 0, flat.width, flat.height);
  const size = fitCanvas ? quadSize(quad) : { w: d.width, h: d.height };
  const k = Math.min(1, 8192 / Math.max(size.w, size.h));
  const out = warpQuad(img, quad, size.w * k, size.h * k);
  const bmp = await createImageBitmap(out);
  const nl: Layer = { ...layer, bitmap: bmp, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  const masks = { ...s.masks };
  delete masks[layer.id];
  const doc: DocumentState = {
    ...d, width: fitCanvas ? out.width : d.width, height: fitCanvas ? out.height : d.height,
    layers: d.layers.map((l) => (l.id === layer.id ? nl : l)),
  };
  s.applyState('Corregir perspectiva', { doc, masks });
  restoreSelection(null);
  if (fitCanvas) s.fitToScreen();
}
