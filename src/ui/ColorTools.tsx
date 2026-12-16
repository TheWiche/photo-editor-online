/** Editores de color avanzado del panel Ajustes: Curvas, Niveles, HSL por color y Balance de color. */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Adjustments, CurvePoint, CurvesSettings, Layer } from '../core/contracts';
import { computeHistogram, curveLut, sanitizeCurve, type Histogram } from '../core/color';
import {
  HSL_RANGES, HSL_SWATCHES, isNeutralColorBalance, isNeutralCurves, isNeutralHsl, isNeutralLevels,
  neutralColorBalance, neutralCurves, neutralHsl, neutralLevels,
} from '../core/defaults';
import { compositor, createCanvas, ctx2d } from '../core/render';
import { getComposite } from '../core/toolRegistry';
import { Segmented, Slider } from './controls';
import { Icon } from './icons';

export type ApplyAdj = (patch: Partial<Adjustments>, coalesce: string, label: string) => void;

/* --------------------------------------------------------- histograma */

/** Histograma de la capa (o de lo que se ve, en capas de ajuste), recalculado al cambiar sus píxeles. */
export function useHistogram(layer: Layer): Histogram | null {
  const key = layer.kind === 'adjustment' ? 'comp' : (layer.bitmap ?? JSON.stringify(layer.text));
  const [h, setH] = useState<Histogram | null>(null);
  useEffect(() => {
    let cancelled = false;
    const id = window.setTimeout(() => {
      if (cancelled) return;
      const src = layer.kind === 'adjustment' ? getComposite() : compositor.source(layer)?.src;
      if (!src) { setH(null); return; }
      const sw = (src as { width: number }).width, sh = (src as { height: number }).height;
      const k = Math.min(1, 360 / Math.max(sw, sh));
      const c = createCanvas(Math.max(1, sw * k), Math.max(1, sh * k));
      const x = ctx2d(c, { willReadFrequently: true });
      x.drawImage(src as CanvasImageSource, 0, 0, c.width, c.height);
      setH(computeHistogram(x.getImageData(0, 0, c.width, c.height).data));
    }, 60);
    return () => { cancelled = true; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return h;
}

function histPath(arr: Uint32Array, max: number, W: number, H: number): string {
  let d = `M0 ${H}`;
  for (let i = 0; i < 256; i++) d += ` L${(i / 255) * W} ${H - Math.min(1, Math.sqrt(arr[i] / max)) * H}`;
  return `${d} L${W} ${H} Z`;
}

function HistogramBg({ h, W, H, channel }: { h: Histogram | null; W: number; H: number; channel: 'rgb' | 'r' | 'g' | 'b' }) {
  if (!h) return null;
  if (channel !== 'rgb') {
    const col = channel === 'r' ? '#ff5050' : channel === 'g' ? '#50e070' : '#5090ff';
    return <path d={histPath(h[channel], h.max, W, H)} fill={col} opacity={0.28} />;
  }
  return (
    <g style={{ mixBlendMode: 'screen' }}>
      <path d={histPath(h.r, h.max, W, H)} fill="#ff4040" opacity={0.35} />
      <path d={histPath(h.g, h.max, W, H)} fill="#40e060" opacity={0.35} />
      <path d={histPath(h.b, h.max, W, H)} fill="#4070ff" opacity={0.35} />
    </g>
  );
}

/* ------------------------------------------------------------- curvas */

type Ch = keyof CurvesSettings;
const CH_COLOR: Record<Ch, string> = { rgb: '#e8eaef', r: '#ff5f5f', g: '#5fe07a', b: '#5f9bff' };

export function CurvesEditor({ adj, apply, hist }: { adj: Adjustments; apply: ApplyAdj; hist: Histogram | null }) {
  const [ch, setCh] = useState<Ch>('rgb');
  const curves = adj.curves ?? neutralCurves();
  const pts = sanitizeCurve(curves[ch]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ idx: number; key: string } | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const S = 256;
  const lut = useMemo(() => curveLut(pts), [JSON.stringify(pts)]); // eslint-disable-line react-hooks/exhaustive-deps
  const path = useMemo(() => { let d = ''; for (let i = 0; i < 256; i++) d += `${i ? 'L' : 'M'}${i} ${255 - lut[i]}`; return d; }, [lut]);

  const set = (next: CurvePoint[], key: string, label = 'Curvas') => apply({ curves: { ...curves, [ch]: next } }, key, label);
  const toPt = (e: { clientX: number; clientY: number }): CurvePoint => {
    const r = svg.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * 255), Math.round((1 - (e.clientY - r.top) / r.height) * 255)];
  };
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    const p = toPt(e);
    const r = svg.current!.getBoundingClientRect();
    const tol = (10 / r.width) * 255;
    let idx = pts.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < tol * 1.4);
    const key = `curves:${ch}:${Date.now()}`;
    let next = pts;
    if (idx < 0) {
      next = sanitizeCurve([...pts, [p[0], lut[Math.max(0, Math.min(255, p[0]))]]]);
      idx = next.findIndex(([x]) => x === Math.max(0, Math.min(255, p[0])));
      set(next, key);
    }
    drag.current = { idx, key };
    setActive(idx);
    svg.current!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = toPt(e);
    const next = pts.map((p) => [...p] as CurvePoint);
    const i = d.idx;
    if (!next[i]) return;
    const outside = y < -40 || y > 295;
    if (outside && i > 0 && i < next.length - 1) {
      next.splice(i, 1); drag.current = null; setActive(null); set(next, d.key, 'Quitar punto de curva'); return;
    }
    const lo = i > 0 ? next[i - 1][0] + 1 : 0, hi = i < next.length - 1 ? next[i + 1][0] - 1 : 255;
    next[i] = [Math.max(lo, Math.min(hi, x)), Math.max(0, Math.min(255, y))];
    set(next, d.key);
  };
  const onUp = () => { drag.current = null; };
  const onDouble = (e: React.MouseEvent<SVGSVGElement>) => {
    const p = toPt(e);
    const i = pts.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 14);
    if (i > 0 && i < pts.length - 1) { const next = pts.slice(); next.splice(i, 1); set(next, `curves:del:${Date.now()}`, 'Quitar punto de curva'); setActive(null); }
  };
  const nudge = (dx: number, dy: number) => {
    if (active == null || !pts[active]) return;
    const next = pts.map((p) => [...p] as CurvePoint);
    next[active] = [next[active][0] + dx, Math.max(0, Math.min(255, next[active][1] + dy))];
    set(next, `curves:key:${ch}:${active}`);
  };
  const presets: { name: string; pts: CurvePoint[] }[] = [
    { name: 'Contraste S', pts: [[0, 0], [64, 48], [192, 208], [255, 255]] },
    { name: 'Mate', pts: [[0, 32], [128, 128], [255, 240]] },
    { name: 'Aclarar', pts: [[0, 0], [110, 145], [255, 255]] },
  ];

  return (
    <div className="curves">
      <div className="panel-row gap">
        <Segmented<Ch> label="Canal" value={ch} onChange={(c) => { setCh(c); setActive(null); }} options={[
          { value: 'rgb', label: 'RGB', title: 'Luminosidad (los tres canales)' },
          { value: 'r', label: 'R', title: 'Canal rojo (más rojo ↑ / más cian ↓)' },
          { value: 'g', label: 'G', title: 'Canal verde (más verde ↑ / más magenta ↓)' },
          { value: 'b', label: 'B', title: 'Canal azul (más azul ↑ / más amarillo ↓)' },
        ]} />
        <button type="button" className="slider-reset" disabled={isNeutralCurves(adj.curves)} title="Restablecer curvas" aria-label="Restablecer curvas"
          onClick={() => apply({ curves: undefined }, `curves:reset:${Date.now()}`, 'Restablecer curvas')}><Icon name="reset" size={12} /></button>
      </div>
      <svg ref={svg} className="curves-svg" viewBox={`-2 -2 ${S + 3} ${S + 3}`} role="application" tabIndex={0}
        aria-label={`Editor de curvas, canal ${ch.toUpperCase()}. Clic para añadir punto, arrastra para moverlo, doble clic o arrastra fuera para quitarlo. Flechas mueven el punto activo.`}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble}
        onKeyDown={(e) => {
          const st = e.shiftKey ? 8 : 1;
          if (e.key === 'ArrowUp') { e.preventDefault(); nudge(0, st); }
          if (e.key === 'ArrowDown') { e.preventDefault(); nudge(0, -st); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(-st, 0); }
          if (e.key === 'ArrowRight') { e.preventDefault(); nudge(st, 0); }
          if (e.key === 'Tab' && pts.length) { /* deja pasar el foco */ }
        }}>
        <rect x={0} y={0} width={S - 1} height={S - 1} className="curves-bg" />
        <HistogramBg h={hist} W={255} H={255} channel={ch} />
        {[64, 128, 192].map((v) => <g key={v}><line x1={v} y1={0} x2={v} y2={255} className="curves-grid" /><line x1={0} y1={v} x2={255} y2={v} className="curves-grid" /></g>)}
        <line x1={0} y1={255} x2={255} y2={0} className="curves-diag" />
        <path d={path} fill="none" stroke={CH_COLOR[ch]} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={255 - y} r={5} className={`curves-pt ${i === active ? 'is-on' : ''}`} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="curves-foot">
        {active != null && pts[active] ? <span className="muted">Entrada {pts[active][0]} → Salida {pts[active][1]}</span> : <span className="muted">Clic: añadir punto · Doble clic: quitar</span>}
      </div>
      <div className="preset-list">
        {presets.map((p) => (
          <button key={p.name} type="button" className="chip" onClick={() => apply({ curves: { ...curves, [ch]: p.pts } }, `curves:preset:${Date.now()}`, `Curva ${p.name}`)}>{p.name}</button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- niveles */

export function LevelsEditor({ adj, apply, hist }: { adj: Adjustments; apply: ApplyAdj; hist: Histogram | null }) {
  const L = adj.levels ?? neutralLevels();
  const set = (patch: Partial<typeof L>, key: string) => apply({ levels: { ...L, ...patch } }, `levels:${key}`, 'Niveles');
  const auto = () => {
    if (!hist) return;
    const total = hist.l.reduce((a, b) => a + b, 0);
    const clip = total * 0.003;
    let acc = 0, lo = 0, hi = 255;
    for (let i = 0; i < 256; i++) { acc += hist.l[i]; if (acc > clip) { lo = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += hist.l[i]; if (acc > clip) { hi = i; break; } }
    if (hi - lo < 10) return;
    apply({ levels: { ...L, inBlack: lo, inWhite: hi } }, `levels:auto:${Date.now()}`, 'Niveles automáticos');
  };
  return (
    <div className="levels">
      <svg className="levels-hist" viewBox="0 0 256 80" preserveAspectRatio="none" aria-hidden="true">
        {hist && <path d={histPath(hist.l, hist.max, 255, 80)} fill="#b9becb" opacity={0.55} />}
        <line x1={L.inBlack} x2={L.inBlack} y1={0} y2={80} stroke="#000" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <line x1={L.inBlack + (L.inWhite - L.inBlack) * Math.pow(0.5, L.gamma)} x2={L.inBlack + (L.inWhite - L.inBlack) * Math.pow(0.5, L.gamma)} y1={0} y2={80} stroke="#8a909d" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <line x1={L.inWhite} x2={L.inWhite} y1={0} y2={80} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <Slider label="Punto negro" value={L.inBlack} min={0} max={Math.min(253, L.inWhite - 2)} defaultValue={0}
        help="Todo lo que esté por debajo pasa a negro puro: más contraste en las sombras."
        onChange={(v) => set({ inBlack: v }, 'black')} onReset={() => set({ inBlack: 0 }, 'black')} />
      <Slider label="Gamma (medios tonos)" value={L.gamma} min={0.1} max={5} step={0.01} defaultValue={1}
        help="Aclara (>1) u oscurece (<1) los medios tonos sin tocar el negro ni el blanco."
        onChange={(v) => set({ gamma: v }, 'gamma')} onReset={() => set({ gamma: 1 }, 'gamma')} />
      <Slider label="Punto blanco" value={L.inWhite} min={Math.max(2, L.inBlack + 2)} max={255} defaultValue={255}
        help="Todo lo que esté por encima pasa a blanco puro: luces más limpias."
        onChange={(v) => set({ inWhite: v }, 'white')} onReset={() => set({ inWhite: 255 }, 'white')} />
      <Slider label="Salida: negro" value={L.outBlack} min={0} max={254} defaultValue={0}
        help="Sube el negro más profundo (aspecto mate o desvaído)."
        onChange={(v) => set({ outBlack: Math.min(v, L.outWhite - 1) }, 'oblack')} onReset={() => set({ outBlack: 0 }, 'oblack')} />
      <Slider label="Salida: blanco" value={L.outWhite} min={1} max={255} defaultValue={255}
        help="Baja el blanco más brillante (luces suaves, sin quemar)."
        onChange={(v) => set({ outWhite: Math.max(v, L.outBlack + 1) }, 'owhite')} onReset={() => set({ outWhite: 255 }, 'owhite')} />
      <div className="panel-row gap">
        <button type="button" className="btn btn-sm" onClick={auto} disabled={!hist} title="Estira el histograma para usar todo el rango tonal"><Icon name="wand" size={14} /> Auto</button>
        <button type="button" className="btn btn-sm" disabled={isNeutralLevels(adj.levels)} onClick={() => apply({ levels: undefined }, `levels:reset:${Date.now()}`, 'Restablecer niveles')}><Icon name="reset" size={14} /> Restablecer</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- HSL */

export function HslEditor({ adj, apply }: { adj: Adjustments; apply: ApplyAdj }) {
  const [mode, setMode] = useState<'hue' | 'sat' | 'lum'>('sat');
  const H = adj.hsl ?? neutralHsl();
  const set = (i: number, v: number) => {
    const arr = H[mode].slice(); arr[i] = v;
    apply({ hsl: { ...H, [mode]: arr } }, `hsl:${mode}:${i}`, 'HSL');
  };
  const helps = {
    hue: 'Desplaza el tono sólo de los colores de este rango (p. ej. verdes más amarillentos).',
    sat: 'Intensidad sólo de este rango de color: -100 lo deja gris.',
    lum: 'Aclara u oscurece sólo este color (p. ej. cielos azules más oscuros).',
  };
  return (
    <div className="hsl">
      <div className="panel-row gap">
        <Segmented<'hue' | 'sat' | 'lum'> label="Propiedad" value={mode} onChange={setMode} options={[
          { value: 'hue', label: 'Tono', title: 'Cambiar el matiz de cada color' },
          { value: 'sat', label: 'Saturación', title: 'Intensidad de cada color' },
          { value: 'lum', label: 'Luminancia', title: 'Claridad de cada color' },
        ]} />
        <button type="button" className="slider-reset" disabled={isNeutralHsl(adj.hsl)} title="Restablecer HSL" aria-label="Restablecer HSL"
          onClick={() => apply({ hsl: undefined }, `hsl:reset:${Date.now()}`, 'Restablecer HSL')}><Icon name="reset" size={12} /></button>
      </div>
      {HSL_RANGES.map((name, i) => (
        <div key={name} className="hsl-row" style={{ ['--sw' as string]: HSL_SWATCHES[i] }}>
          <Slider label={name} value={H[mode][i] ?? 0} min={-100} max={100} defaultValue={0} help={helps[mode]}
            onChange={(v) => set(i, v)} onReset={() => set(i, 0)} />
        </div>
      ))}
    </div>
  );
}

/* --------------------------------------------------- balance de color */

const RANGES = [{ id: 'shadows', label: 'Sombras' }, { id: 'midtones', label: 'Medios tonos' }, { id: 'highlights', label: 'Luces' }] as const;

export function ColorBalanceEditor({ adj, apply }: { adj: Adjustments; apply: ApplyAdj }) {
  const [range, setRange] = useState<'shadows' | 'midtones' | 'highlights'>('midtones');
  const B = adj.colorBalance ?? neutralColorBalance();
  const set = (c: number, v: number) => {
    const arr = [...B[range]] as [number, number, number]; arr[c] = v;
    apply({ colorBalance: { ...B, [range]: arr } }, `cb:${range}:${c}`, 'Balance de color');
  };
  const axes = [
    { label: 'Cian ↔ Rojo', cls: 'cb-cr', help: 'Negativo añade cian; positivo, rojo.' },
    { label: 'Magenta ↔ Verde', cls: 'cb-mg', help: 'Negativo añade magenta; positivo, verde.' },
    { label: 'Amarillo ↔ Azul', cls: 'cb-yb', help: 'Negativo añade amarillo; positivo, azul.' },
  ];
  return (
    <div className="cbalance">
      <div className="panel-row gap">
        <Segmented<'shadows' | 'midtones' | 'highlights'> label="Rango tonal" value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r.id, label: r.label }))} />
        <button type="button" className="slider-reset" disabled={isNeutralColorBalance(adj.colorBalance)} title="Restablecer balance" aria-label="Restablecer balance de color"
          onClick={() => apply({ colorBalance: undefined }, `cb:reset:${Date.now()}`, 'Restablecer balance de color')}><Icon name="reset" size={12} /></button>
      </div>
      {axes.map((a, c) => (
        <div key={a.label} className={`cb-row ${a.cls}`}>
          <Slider label={a.label} value={B[range][c]} min={-100} max={100} defaultValue={0} help={a.help}
            onChange={(v) => set(c, v)} onReset={() => set(c, 0)} />
        </div>
      ))}
      <label className="switch">
        <input type="checkbox" checked={B.preserveLuminosity}
          onChange={(e) => apply({ colorBalance: { ...B, preserveLuminosity: e.target.checked } }, `cb:pl:${Date.now()}`, 'Balance de color')} />
        <span className="switch-track" aria-hidden="true" />
        <span>Conservar luminosidad</span>
      </label>
    </div>
  );
}

/** Sección plegable. */
export function Section({ title, changed, children, defaultOpen = false, help }: { title: string; changed?: boolean; children: React.ReactNode; defaultOpen?: boolean; help?: string }) {
  return (
    <details className="adj-section" open={defaultOpen}>
      <summary title={help}><span>{title}</span>{changed && <span className="badge">activo</span>}</summary>
      <div className="adj-section-body">{children}</div>
    </details>
  );
}
