import { useEffect, useMemo, useRef, useState } from 'react';
import type { Adjustments, Layer } from '../core/contracts';
import { DEFAULT_ADJUSTMENTS, isDefaultAdjustments, isNeutralColorBalance, isNeutralCurves, isNeutralHsl, isNeutralLevels, type BasicAdjustmentKey } from '../core/defaults';
import { getSelection } from '../core/selection';
import { ColorBalanceEditor, CurvesEditor, HslEditor, LevelsEditor, Section, useHistogram, type ApplyAdj } from './ColorTools';
import { useHasSelection } from './tools/common';
import { useUI } from './uiStore';
import { compositor, createCanvas, ctx2d, renderAdjusted, type AnyCanvas } from '../core/render';
import { selectActiveLayer, useEditor } from '../core/store';
import { ADJUSTMENT_GROUPS, FILTER_PRESETS, scalePreset, type FilterPreset } from '../core/tools';
import { Slider } from './controls';
import { Icon } from './icons';

function NoLayer() {
  return <p className="empty">Selecciona una capa de imagen o texto para ajustarla.</p>;
}

function CompareButton() {
  const setCompare = useEditor((s) => s.setCompare);
  return (
    <button type="button" className="btn btn-sm"
      onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setCompare(true); }} onKeyUp={() => setCompare(false)}
      title="Mantén pulsado para ver el original">
      <Icon name="compare" size={15} /> Comparar
    </button>
  );
}

/**
 * Aplica ajustes a la capa activa. Si hay una selección y la capa activa no es de ajuste,
 * crea una CAPA DE AJUSTE limitada a la selección (no destructivo) y la deja activa.
 */
export function applyAdjustmentsSmart(layer: Layer, patch: Partial<Adjustments>, coalesce: string, label: string, replace = false) {
  const ed = useEditor.getState();
  const sel = getSelection();
  if (sel && layer.kind !== 'adjustment') {
    ed.addAdjustmentLayer(patch, sel, `Ajuste (selección)`);
    useUI.getState().toast('Creada una capa de ajuste limitada a la selección', 'success');
    return;
  }
  ed.applyAdjustments(patch, { layerId: layer.id, label, coalesce: `${coalesce}:${layer.id}`, replace });
}

function SelectionNotice({ layer }: { layer: Layer }) {
  const has = useHasSelection();
  if (layer.kind === 'adjustment') {
    return <p className="notice">Capa de ajuste{layer.bitmap ? ' con región' : ''}: afecta a todas las capas de debajo{layer.bitmap ? ', sólo dentro de su zona' : ''}. Puedes ocultarla, cambiar su opacidad o borrarla en Capas.</p>;
  }
  if (!has) return null;
  return <p className="notice"><Icon name="selRect" size={14} /> Hay una selección activa: el próximo ajuste creará una capa de ajuste que sólo actúa dentro de ella.</p>;
}

export function AdjustmentsPanel() {
  const layer = useEditor(selectActiveLayer);
  const ed = useEditor.getState();
  if (!layer) return <NoLayer />;
  return <AdjustmentsBody layer={layer} ed={ed} />;
}

function AdjustmentsBody({ layer, ed }: { layer: Layer; ed: ReturnType<typeof useEditor.getState> }) {
  const a = layer.adjustments;
  const hist = useHistogram(layer);
  const set = (key: BasicAdjustmentKey, v: number | boolean) => applyAdjustmentsSmart(layer, { [key]: v }, `adj:${key}`, 'Ajuste');
  const apply: ApplyAdj = (patch, coalesce, label) => applyAdjustmentsSmart(layer, patch, coalesce, label);
  return (
    <div className="adjust-panel">
      <div className="panel-row">
        <p className="panel-hint">Ajustes no destructivos de «{layer.name}»: puedes cambiarlos o quitarlos cuando quieras.</p>
      </div>
      <SelectionNotice layer={layer} />
      <div className="panel-row gap">
        <CompareButton />
        <button type="button" className="btn btn-sm" disabled={isDefaultAdjustments(a)} onClick={() => ed.resetAdjustments(layer.id)}>
          <Icon name="reset" size={15} /> Restablecer
        </button>
        <button type="button" className="btn btn-sm" title="Capa que ajusta todo lo que tiene debajo (con la selección, sólo esa zona)"
          onClick={() => ed.addAdjustmentLayer({}, getSelection(), getSelection() ? 'Ajuste (selección)' : 'Capa de ajuste')}>
          <Icon name="plus" size={15} /> Capa de ajuste
        </button>
      </div>
      {ADJUSTMENT_GROUPS.map((g) => (
        <fieldset key={g.title} className="adj-group">
          <legend>{g.title}</legend>
          {g.items.map((it) => (
            <Slider key={it.key} label={it.label} value={a[it.key]} min={it.min} max={it.max} help={it.help}
              defaultValue={DEFAULT_ADJUSTMENTS[it.key]}
              onChange={(v) => set(it.key, v)} onReset={() => set(it.key, DEFAULT_ADJUSTMENTS[it.key])} />
          ))}
          {g.title === 'Color' && (
            <label className="switch">
              <input type="checkbox" checked={a.grayscale} onChange={(e) => set('grayscale', e.target.checked)} />
              <span className="switch-track" aria-hidden="true" />
              <span>Blanco y negro</span>
            </label>
          )}
        </fieldset>
      ))}
      <fieldset className="adj-group">
        <legend>Color avanzado</legend>
        <Section title="Curvas" changed={!isNeutralCurves(a.curves)} defaultOpen
          help="Redibuja la respuesta tonal: arriba aclara, abajo oscurece. Una «S» suave añade contraste.">
          <CurvesEditor adj={a} apply={apply} hist={hist} />
        </Section>
        <Section title="Niveles" changed={!isNeutralLevels(a.levels)} help="Fija el punto negro, el blanco y los medios tonos mirando el histograma.">
          <LevelsEditor adj={a} apply={apply} hist={hist} />
        </Section>
        <Section title="HSL por color" changed={!isNeutralHsl(a.hsl)} help="Cambia tono, saturación o luminancia de un rango de color sin tocar los demás.">
          <HslEditor adj={a} apply={apply} />
        </Section>
        <Section title="Balance de color" changed={!isNeutralColorBalance(a.colorBalance)} help="Tiñe por separado sombras, medios tonos y luces (p. ej. sombras frías y luces cálidas).">
          <ColorBalanceEditor adj={a} apply={apply} />
        </Section>
      </fieldset>
    </div>
  );
}

/* ------------------------------------------------------------ Filtros */

const THUMB = 132;

function smallSource(layer: Layer): AnyCanvas | null {
  const src = compositor.source(layer);
  if (!src) return null;
  const k = Math.min(1, THUMB / Math.max(src.w, src.h));
  const c = createCanvas(src.w * k, src.h * k);
  const ctx = ctx2d(c);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src.src, 0, 0, c.width, c.height);
  return c;
}

function PresetThumb({ src, preset }: { src: AnyCanvas | null; preset: FilterPreset }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !src) return;
    let cancelled = false;
    const id = requestAnimationFrame(() => {
      if (cancelled) return;
      const out = renderAdjusted(src, src.width, src.height, { ...DEFAULT_ADJUSTMENTS, ...preset.adjustments });
      const ctx = c.getContext('2d')!;
      c.width = src.width; c.height = src.height;
      ctx.drawImage(out, 0, 0);
    });
    return () => { cancelled = true; cancelAnimationFrame(id); };
  }, [src, preset]);
  return <canvas ref={ref} className="preset-thumb" aria-hidden="true" />;
}

function matches(a: Adjustments, p: FilterPreset, k: number): boolean {
  const target = { ...DEFAULT_ADJUSTMENTS, ...scalePreset(p, k) };
  return (Object.keys(target) as (keyof Adjustments)[]).every((key) => target[key] === a[key]);
}

export function FiltersPanel() {
  const layer = useEditor(selectActiveLayer);
  const ed = useEditor.getState();
  const [intensity, setIntensity] = useState(100);
  const srcKey = layer ? (layer.bitmap ?? JSON.stringify(layer.text)) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const src = useMemo(() => (layer ? smallSource(layer) : null), [srcKey]);
  if (!layer) return <NoLayer />;
  const current = FILTER_PRESETS.find((p) => p.id !== 'none' && matches(layer.adjustments, p, intensity / 100))
    ?? (isDefaultAdjustments(layer.adjustments) ? FILTER_PRESETS[0] : null);

  const apply = (p: FilterPreset, k = intensity / 100) => {
    if (getSelection() && layer.kind !== 'adjustment') { applyAdjustmentsSmart(layer, scalePreset(p, k), `filter:${p.id}`, `Filtro ${p.name}`); return; }
    ed.applyAdjustments(scalePreset(p, k), { layerId: layer.id, replace: true, label: `Filtro ${p.name}`, coalesce: `filter:${layer.id}:${p.id}` });
  };

  return (
    <div className="filters-panel">
      <p className="panel-hint">Un filtro es una combinación de ajustes. Elige uno y afínalo después en «Ajustes».</p>
      <SelectionNotice layer={layer} />
      <div className="preset-grid" role="radiogroup" aria-label="Filtros">
        {FILTER_PRESETS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={current?.id === p.id}
            className={`preset ${current?.id === p.id ? 'is-on' : ''}`} onClick={() => apply(p)} title={p.description}>
            <PresetThumb src={src} preset={p} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      {current && current.id !== 'none' && (
        <Slider label={`Intensidad de ${current.name}`} value={intensity} min={0} max={100} unit="%" defaultValue={100}
          help="Mezcla el filtro con la foto original. 100 % es el filtro completo."
          onChange={(v) => { setIntensity(v); apply(current, v / 100); }}
          onReset={() => { setIntensity(100); apply(current, 1); }} />
      )}
      <div className="panel-row gap"><CompareButton /></div>
    </div>
  );
}
