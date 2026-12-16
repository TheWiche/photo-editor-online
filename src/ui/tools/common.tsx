import { useEffect, useState } from 'react';
import type { Layer } from '../../core/contracts';
import { getSelection, subscribeSelection } from '../../core/selection';
import {
  copySelectionToLayer, deleteSelection, deselect, featherSelection, growSelection, invertSelection, selectAll,
} from '../../core/selectionOps';
import { useEditor } from '../../core/store';
import { useToolSettings } from '../../core/toolSettings';
import type { ToolPointerContext } from '../../core/toolRegistry';
import { Segmented } from '../controls';
import { Icon } from '../icons';
import { IconButton } from '../Tooltip';
import { useUI } from '../uiStore';

export function OptRange({ label, value, min, max, step = 1, onChange, unit = '', title }: {
  label: string; value: number; min: number; max: number; step?: number; onChange(v: number): void; unit?: string; title?: string;
}) {
  return (
    <label className="opt-range" title={title}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={`${value}${unit}`} />
      <output>{step < 1 ? value.toFixed(1) : Math.round(value)}{unit}</output>
    </label>
  );
}

export function Check({ label, checked, onChange, title }: { label: string; checked: boolean; onChange(v: boolean): void; title?: string }) {
  return (
    <label className="opt-check" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function useHasSelection() {
  const [has, setHas] = useState(() => !!getSelection());
  useEffect(() => subscribeSelection(() => setHas(!!getSelection())), []);
  return has;
}

export function SelModeControl() {
  const mode = useToolSettings((s) => s.selMode);
  const set = useToolSettings((s) => s.set);
  return (
    <Segmented label="Modo de selección" value={mode} onChange={(selMode) => set({ selMode })} options={[
      { value: 'new', label: 'Nueva', title: 'Sustituye la selección' },
      { value: 'add', label: '+', title: 'Añadir a la selección (o mantén Mayús)' },
      { value: 'subtract', label: '−', title: 'Restar de la selección (o mantén Alt)' },
      { value: 'intersect', label: '∩', title: 'Intersecar (Mayús+Alt)' },
    ]} />
  );
}

/** Acciones comunes de selección: todo, invertir, plumar, expandir/contraer, copiar, borrar. */
export function SelectionActions() {
  const has = useHasSelection();
  const [px, setPx] = useState(8);
  const toast = useUI((s) => s.toast);
  return (
    <>
      <span className="opt-sep" />
      <IconButton label="Seleccionar todo" shortcut="Ctrl+A" onClick={selectAll}><Icon name="selRect" size={16} /></IconButton>
      <IconButton label="Deseleccionar" shortcut="Ctrl+D" disabled={!has} onClick={deselect}><Icon name="x" size={16} /></IconButton>
      <IconButton label="Invertir selección" shortcut="Ctrl+Shift+I" desc="Selecciona lo que no estaba seleccionado." onClick={invertSelection}><Icon name="compare" size={16} /></IconButton>
      <span className="num-field" title="Radio en px para plumar, expandir y contraer">
        <input type="number" min={1} max={500} value={px} aria-label="Radio (px)" onChange={(e) => setPx(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} />
        <span className="num-suffix">px</span>
      </span>
      <button type="button" className="chip" disabled={!has} onClick={() => featherSelection(px)} title="Suaviza el borde de la selección para que las ediciones se fundan sin cortes (Mayús+F6)">Plumar</button>
      <button type="button" className="chip" disabled={!has} onClick={() => growSelection(px)} title="Agranda la selección hacia fuera">Expandir</button>
      <button type="button" className="chip" disabled={!has} onClick={() => growSelection(-px)} title="Encoge la selección hacia dentro">Contraer</button>
      <span className="opt-sep" />
      <button type="button" className="chip" disabled={!has} title="Copia lo seleccionado de la capa activa a una capa nueva (Ctrl+J)"
        onClick={() => { void copySelectionToLayer().then((ok) => toast(ok ? 'Copiado a una capa nueva' : 'No hay píxeles seleccionados en la capa activa', ok ? 'success' : 'info')); }}>
        <Icon name="duplicate" size={14} />Copiar a capa
      </button>
      <button type="button" className="chip" disabled={!has} title="Oculta lo seleccionado con la máscara de la capa (no destructivo, Supr)"
        onClick={() => { void deleteSelection(); }}>
        <Icon name="trash" size={14} />Borrar
      </button>
    </>
  );
}

export function BrushControls({ sizeLabel = 'Tamaño', hardness = true, opacity = false }: { sizeLabel?: string; hardness?: boolean; opacity?: boolean }) {
  const brush = useEditor((s) => s.brush);
  const setBrush = useEditor((s) => s.setBrush);
  return (
    <>
      <OptRange label={sizeLabel} min={1} max={500} value={brush.size} unit="px" onChange={(size) => setBrush({ size })} title="Teclas [ y ]" />
      {hardness && <OptRange label="Dureza" min={0} max={100} value={Math.round(brush.hardness * 100)} unit="%" onChange={(v) => setBrush({ hardness: v / 100 })} />}
      {opacity && <OptRange label="Opacidad" min={1} max={100} value={Math.round(brush.opacity * 100)} unit="%" onChange={(v) => setBrush({ opacity: v / 100 })} />}
    </>
  );
}

export const brushRadius = () => useEditor.getState().brush.size / 2;

/** Comprueba que la capa activa admite retoque de píxeles; avisa si no. */
export function editableImageLayer(ctx: ToolPointerContext): Layer | null {
  const l = ctx.layer;
  if (!l) { ctx.toast('Selecciona una capa en el panel Capas'); return null; }
  if (l.kind !== 'image' || !l.bitmap) { ctx.toast('Esta herramienta funciona sobre capas de imagen'); return null; }
  if (l.locked) { ctx.toast('La capa está bloqueada: desbloquéala en el panel Capas'); return null; }
  if (!l.visible) { ctx.toast('La capa está oculta'); return null; }
  return l;
}

/** Radio del pincel en px locales de la capa. */
export function localRadius(layer: Layer, docRadius: number) {
  const s = (Math.abs(layer.scaleX) + Math.abs(layer.scaleY)) / 2 || 1;
  return Math.max(0.5, docRadius / s);
}
