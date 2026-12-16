/**
 * Motor de retoque por pinceladas sobre la capa activa (coordenadas locales de la capa):
 * tampón de clonar, pincel corrector, desenfoque/pixelado de zona y licuar.
 * Mientras se pinta, el resultado se muestra con una edición en vivo de tipo «replace»
 * (sin tocar el store); al soltar se confirma con replaceLayerBitmap ⇒ un paso de deshacer.
 * La selección activa limita siempre dónde actúa el pincel.
 */
import type { Layer } from './contracts';
import { bumpLiveEdit, canvasFilterSupported, createCanvas, ctx2d, layerSize, setLiveEdit, type AnyCanvas, type Ctx2D } from './render';
import { selectionForLayer } from './selectionOps';
import { useEditor } from './store';
import type { Point, Rect } from './defaults';

export type PatchPainter = (g: Ctx2D, x0: number, y0: number, size: number) => void;

/** Sesión de pinceladas sobre una copia de trabajo de la capa. */
export class PixelStroke {
  readonly w: number;
  readonly h: number;
  readonly orig: AnyCanvas;
  readonly work: AnyCanvas;
  readonly wctx: Ctx2D;
  readonly sel: AnyCanvas | null;
  /** Huella acumulada de la pincelada (alfa), para efectos aplicados al soltar. */
  readonly trace: AnyCanvas;
  private tctx: Ctx2D;
  private patch: AnyCanvas | null = null;
  private version = 0;
  bounds: Rect | null = null;

  constructor(readonly layer: Layer) {
    const { w, h } = layerSize(layer);
    this.w = w; this.h = h;
    this.orig = createCanvas(w, h);
    ctx2d(this.orig).drawImage(layer.bitmap!, 0, 0);
    this.work = createCanvas(w, h);
    this.wctx = ctx2d(this.work, { willReadFrequently: true });
    this.wctx.drawImage(this.orig, 0, 0);
    this.sel = selectionForLayer(layer);
    this.trace = createCanvas(w, h);
    this.tctx = ctx2d(this.trace, { willReadFrequently: true });
    setLiveEdit({ layerId: layer.id, kind: 'replace', canvas: this.work, opacity: 1, version: 0 });
  }

  private patchCanvas(size: number) {
    if (!this.patch || this.patch.width < size || this.patch.height < size) this.patch = createCanvas(size, size);
    return this.patch;
  }

  /** Pinta un toque circular: `paint` rellena el parche (origen = esquina x0,y0 en coordenadas de capa). */
  dab(c: Point, radius: number, hardness: number, opacity: number, paint: PatchPainter) {
    const r = Math.max(0.5, radius);
    const size = Math.ceil(r * 2) + 2;
    const x0 = Math.floor(c.x - r) - 1, y0 = Math.floor(c.y - r) - 1;
    const p = this.patchCanvas(size);
    const g = ctx2d(p);
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, size, size);
    paint(g, x0, y0, size);
    // forma del pincel
    const lx = c.x - x0, ly = c.y - y0;
    const grad = g.createRadialGradient(lx, ly, r * Math.min(0.98, hardness), lx, ly, r);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    if (this.sel) g.drawImage(this.sel, x0, y0, size, size, 0, 0, size, size);
    g.restore();
    this.wctx.globalAlpha = opacity;
    this.wctx.drawImage(p, 0, 0, size, size, x0, y0, size, size);
    this.wctx.globalAlpha = 1;
    // huella
    const tg = this.tctx.createRadialGradient(c.x, c.y, r * Math.min(0.98, hardness), c.x, c.y, r);
    tg.addColorStop(0, 'rgba(0,0,0,1)');
    tg.addColorStop(1, 'rgba(0,0,0,0)');
    this.tctx.globalCompositeOperation = 'lighter';
    this.tctx.globalAlpha = opacity;
    this.tctx.fillStyle = tg;
    this.tctx.fillRect(x0, y0, size, size);
    this.tctx.globalAlpha = 1;
    const b = { x: x0, y: y0, w: size, h: size };
    this.bounds = this.bounds ? unionRect(this.bounds, b) : b;
  }

  /** Recorre el segmento a pasos regulares llamando a `fn` en cada punto. */
  static walk(from: Point, to: Point, spacing: number, fn: (p: Point) => void): Point {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist < spacing) return from;
    const n = Math.floor(dist / spacing);
    let last = from;
    for (let i = 1; i <= n; i++) { last = { x: from.x + ((to.x - from.x) * i * spacing) / dist, y: from.y + ((to.y - from.y) * i * spacing) / dist }; fn(last); }
    return last;
  }

  refresh() { this.version++; bumpLiveEdit(); }

  async commit(label: string) {
    try {
      const bmp = await createImageBitmap(this.work);
      useEditor.getState().replaceLayerBitmap(this.layer.id, bmp, undefined, label);
    } finally { setLiveEdit(null); }
  }
  cancel() { setLiveEdit(null); }
}

export function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/* ----------------------------------------------------------- utilidades */

/** Desenfoque de caja separable (3 pasadas ≈ gaussiano) sobre canales flotantes in situ. */
export function blurChannels(chs: Float32Array[], w: number, h: number, radius: number) {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(w * h);
  for (const ch of chs) {
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let acc = 0;
        for (let x = -r; x <= r; x++) acc += ch[row + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) {
          tmp[row + x] = acc / (2 * r + 1);
          acc += ch[row + Math.min(w - 1, x + r + 1)] - ch[row + Math.max(0, x - r)];
        }
      }
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) {
          ch[y * w + x] = acc / (2 * r + 1);
          acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
        }
      }
    }
  }
}

/**
 * Pincel corrector: dentro de la huella, conserva la TEXTURA de lo clonado (alta frecuencia)
 * y toma el COLOR/LUZ (baja frecuencia) del entorno del destino, interpolado desde fuera de la huella.
 */
export function healStroke(s: PixelStroke, radius: number) {
  if (!s.bounds) return;
  const m = Math.ceil(radius * 1.6) + 4;
  const x0 = Math.max(0, s.bounds.x - m), y0 = Math.max(0, s.bounds.y - m);
  const x1 = Math.min(s.w, s.bounds.x + s.bounds.w + m), y1 = Math.min(s.h, s.bounds.y + s.bounds.h + m);
  const w = x1 - x0, h = y1 - y0;
  if (w < 2 || h < 2) return;
  const C = s.wctx.getImageData(x0, y0, w, h);
  const D = ctx2d(s.orig, { willReadFrequently: true }).getImageData(x0, y0, w, h).data;
  const T = ctx2d(s.trace, { willReadFrequently: true }).getImageData(x0, y0, w, h).data;
  const n = w * h;
  const M = new Float32Array(n);
  const S = s.sel ? ctx2d(s.sel, { willReadFrequently: true }).getImageData(x0, y0, w, h).data : null;
  for (let i = 0; i < n; i++) M[i] = Math.min(1, T[i * 4 + 3] / 255) * (S ? S[i * 4 + 3] / 255 : 1);
  const c = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const lo = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = M[i] > 0.02 ? 0 : 1; // peso: sólo fuera de la huella
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { c[k][i] = C.data[i * 4 + k]; lo[k][i] = D[i * 4 + k] * out[i]; }
  const hi = c.map((a) => a.slice());
  const rad = Math.max(2, radius * 0.5);
  blurChannels(hi, w, h, rad);           // baja frecuencia del clon
  blurChannels([...lo, out], w, h, radius); // color del entorno (convolución normalizada)
  const d = C.data;
  for (let i = 0; i < n; i++) {
    const a = M[i];
    if (a <= 0) continue;
    const wt = out[i] > 1e-4 ? 1 / out[i] : 0;
    for (let k = 0; k < 3; k++) {
      const env = wt ? lo[k][i] * wt : hi[k][i];
      const v = c[k][i] - hi[k][i] + env;
      d[i * 4 + k] = d[i * 4 + k] * (1 - a) + v * a;
    }
  }
  s.wctx.putImageData(C, x0, y0);
  s.refresh();
}

/** Versión desenfocada o pixelada de una región de `src` (alineada a una rejilla global). */
export function effectRegion(src: AnyCanvas, kind: 'blur' | 'pixelate', amount: number, x0: number, y0: number, size: number): AnyCanvas {
  const out = createCanvas(size, size);
  const g = ctx2d(out);
  if (kind === 'blur') {
    const r = Math.max(0.5, amount);
    const m = Math.ceil(r * 2);
    if (canvasFilterSupported()) {
      const tmp = createCanvas(size + 2 * m, size + 2 * m);
      const t = ctx2d(tmp);
      t.drawImage(src, x0 - m, y0 - m, size + 2 * m, size + 2 * m, 0, 0, size + 2 * m, size + 2 * m);
      g.filter = `blur(${r.toFixed(2)}px)`;
      g.drawImage(tmp, -m, -m);
      g.filter = 'none';
    } else {
      const f = Math.max(1, r / 2);
      const sm = createCanvas((size + 2 * m) / f, (size + 2 * m) / f);
      ctx2d(sm).drawImage(src, x0 - m, y0 - m, size + 2 * m, size + 2 * m, 0, 0, sm.width, sm.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(sm, -m, -m, size + 2 * m, size + 2 * m);
    }
  } else {
    const b = Math.max(2, Math.round(amount));
    const gx = Math.floor(x0 / b) * b, gy = Math.floor(y0 / b) * b;
    const cells = Math.ceil((size + (x0 - gx) + b) / b), cellsY = Math.ceil((size + (y0 - gy) + b) / b);
    const sm = createCanvas(cells, cellsY);
    const s = ctx2d(sm);
    s.imageSmoothingEnabled = true;
    s.imageSmoothingQuality = 'medium';
    s.drawImage(src, gx, gy, cells * b, cellsY * b, 0, 0, cells, cellsY);
    g.imageSmoothingEnabled = false;
    g.drawImage(sm, 0, 0, cells, cellsY, gx - x0, gy - y0, cells * b, cellsY * b);
  }
  return out;
}

/** Desenfoca/pixela toda la capa dentro de la selección (o la capa entera). */
export async function applyEffectToLayer(layer: Layer, kind: 'blur' | 'pixelate', amount: number) {
  const { w, h } = layerSize(layer);
  const src = createCanvas(w, h);
  ctx2d(src).drawImage(layer.bitmap!, 0, 0);
  const fx = effectRegion(src, kind, amount, 0, 0, Math.max(w, h));
  const sel = selectionForLayer(layer);
  if (sel) { const f = ctx2d(fx); f.globalCompositeOperation = 'destination-in'; f.drawImage(sel, 0, 0); }
  ctx2d(src).drawImage(fx, 0, 0);
  const bmp = await createImageBitmap(src);
  useEditor.getState().replaceLayerBitmap(layer.id, bmp, undefined, kind === 'blur' ? 'Desenfocar zona' : 'Pixelar zona');
}

/* ---------------------------------------------------------------- licuar */

export type LiquifyMode = 'push' | 'bloat' | 'pucker' | 'restore';

/**
 * Licuar con campo de desplazamiento en rejilla (cada `step` px). Cada píxel de salida muestrea
 * el original en p + d(p). Sólo se recalcula la zona del pincel ⇒ fluido en imágenes grandes.
 */
export class LiquifySession {
  readonly stroke: PixelStroke;
  private step: number;
  private gw: number;
  private gh: number;
  private dx: Float32Array;
  private dy: Float32Array;
  private src: Uint8ClampedArray;
  private selA: Uint8ClampedArray | null = null;

  constructor(layer: Layer) {
    this.stroke = new PixelStroke(layer);
    const { w, h } = this.stroke;
    this.step = Math.max(1, Math.ceil(Math.sqrt((w * h) / 1_500_000)));
    this.gw = Math.ceil(w / this.step) + 1;
    this.gh = Math.ceil(h / this.step) + 1;
    this.dx = new Float32Array(this.gw * this.gh);
    this.dy = new Float32Array(this.gw * this.gh);
    this.src = ctx2d(this.stroke.orig, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    if (this.stroke.sel) {
      const g = createCanvas(this.gw, this.gh);
      const x = ctx2d(g, { willReadFrequently: true });
      x.drawImage(this.stroke.sel, 0, 0, this.gw * this.step, this.gh * this.step, 0, 0, this.gw, this.gh);
      const d = x.getImageData(0, 0, this.gw, this.gh).data;
      this.selA = new Uint8ClampedArray(this.gw * this.gh);
      for (let i = 0; i < this.selA.length; i++) this.selA[i] = d[i * 4 + 3];
    }
  }

  private sampleD(arr: Float32Array, gx: number, gy: number): number {
    const x = Math.min(this.gw - 1.001, Math.max(0, gx)), y = Math.min(this.gh - 1.001, Math.max(0, gy));
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j;
    const k = j * this.gw + i;
    return (arr[k] * (1 - fx) + arr[k + 1] * fx) * (1 - fy) + (arr[k + this.gw] * (1 - fx) + arr[k + this.gw + 1] * fx) * fy;
  }

  /** Aplica un toque y redibuja la zona afectada. */
  dab(mode: LiquifyMode, c: Point, prev: Point, radius: number, strength: number) {
    const s = this.step, r = Math.max(2, radius);
    const gx0 = Math.max(0, Math.floor((c.x - r) / s)), gy0 = Math.max(0, Math.floor((c.y - r) / s));
    const gx1 = Math.min(this.gw - 1, Math.ceil((c.x + r) / s)), gy1 = Math.min(this.gh - 1, Math.ceil((c.y + r) / s));
    if (gx1 < gx0 || gy1 < gy0) return;
    const ddx = c.x - prev.x, ddy = c.y - prev.y;
    const odx = mode === 'push' ? this.dx.slice() : this.dx, ody = mode === 'push' ? this.dy.slice() : this.dy;
    for (let j = gy0; j <= gy1; j++) {
      for (let i = gx0; i <= gx1; i++) {
        const px = i * s, py = j * s;
        const dist2 = ((px - c.x) ** 2 + (py - c.y) ** 2) / (r * r);
        if (dist2 >= 1) continue;
        let wgt = (1 - dist2) ** 2 * strength;
        const k = j * this.gw + i;
        if (this.selA) wgt *= this.selA[k] / 255;
        if (wgt <= 0) continue;
        if (mode === 'push') {
          const bx = (px - ddx * wgt) / s, by = (py - ddy * wgt) / s;
          this.dx[k] = this.sampleD(odx, bx, by) - ddx * wgt;
          this.dy[k] = this.sampleD(ody, bx, by) - ddy * wgt;
        } else if (mode === 'bloat' || mode === 'pucker') {
          const sign = mode === 'bloat' ? -1 : 1;
          const kk = 0.08 * wgt * sign;
          this.dx[k] += (px - c.x) * kk;
          this.dy[k] += (py - c.y) * kk;
        } else {
          this.dx[k] *= 1 - wgt * 0.3; this.dy[k] *= 1 - wgt * 0.3;
        }
      }
    }
    this.render({ x: gx0 * s - s, y: gy0 * s - s, w: (gx1 - gx0 + 2) * s, h: (gy1 - gy0 + 2) * s });
  }

  private render(r: Rect) {
    const { w: W, h: H } = this.stroke;
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(W, Math.ceil(r.x + r.w)), y1 = Math.min(H, Math.ceil(r.y + r.h));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    const img = new ImageData(w, h);
    const o = img.data, src = this.src, s = this.step;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const sx = Math.min(W - 1.001, Math.max(0, x + this.sampleD(this.dx, x / s, y / s)));
        const sy = Math.min(H - 1.001, Math.max(0, y + this.sampleD(this.dy, x / s, y / s)));
        const i = sx | 0, j = sy | 0, fx = sx - i, fy = sy - j;
        const a = (j * W + i) * 4, b = a + 4, c = a + W * 4, d = c + 4;
        const q = ((y - y0) * w + (x - x0)) * 4;
        for (let k = 0; k < 4; k++) {
          o[q + k] = (src[a + k] * (1 - fx) + src[b + k] * fx) * (1 - fy) + (src[c + k] * (1 - fx) + src[d + k] * fx) * fy;
        }
      }
    }
    this.stroke.wctx.putImageData(img, x0, y0);
    this.stroke.refresh();
  }
}
