/** Retoque: tampón de clonar, pincel corrector, desenfoque/pixelado de zona y licuar. */
import type { Layer } from '../../core/contracts';
import type { Point } from '../../core/defaults';
import { docToLocal, localToDoc } from '../../core/render';
import { applyEffectToLayer, effectRegion, healStroke, LiquifySession, PixelStroke, type LiquifyMode } from '../../core/retouch';
import { useEditor } from '../../core/store';
import { registerTool, type ToolPointerContext } from '../../core/toolRegistry';
import { toolSettings, useToolSettings } from '../../core/toolSettings';
import { Segmented } from '../controls';
import { useUI } from '../uiStore';
import { BrushControls, Check, OptRange, brushRadius, editableImageLayer, localRadius, useHasSelection } from './common';

/* --------------------------------------------------- clonar / corregir */

let stroke: { s: PixelStroke; last: Point; off: Point; r: number; heal: boolean } | null = null;
/** Desplazamiento (coords. locales) entre destino y origen, persistente en modo alineado. */
let alignedOff: { layerId: string; off: Point } | null = null;
let hoverLocalOff: Point | null = null;

function cloneDown(ctx: ToolPointerContext, heal: boolean) {
  if (ctx.alt) {
    toolSettings().set({ cloneSource: ctx.p });
    alignedOff = null;
    ctx.toast('Origen fijado. Ahora pinta donde quieras copiarlo.', 'success');
    ctx.requestRedraw();
    return;
  }
  const src = toolSettings().cloneSource;
  if (!src) { ctx.toast('Primero mantén Alt y haz clic para elegir el origen'); return; }
  const layer = editableImageLayer(ctx);
  if (!layer) return;
  const dest = ctx.local;
  let off: Point;
  if (toolSettings().cloneAligned && alignedOff?.layerId === layer.id) off = alignedOff.off;
  else { const s = ctx.toLocal(src); off = { x: dest.x - s.x, y: dest.y - s.y }; }
  alignedOff = { layerId: layer.id, off };
  const s = new PixelStroke(layer);
  const b = useEditor.getState().brush;
  const r = localRadius(layer, b.size / 2);
  stroke = { s, last: dest, off, r, heal };
  cloneDab(dest);
  s.refresh();
}

function cloneDab(p: Point) {
  if (!stroke) return;
  const { s, off, r } = stroke;
  const b = useEditor.getState().brush;
  s.dab(p, r, stroke.heal ? Math.max(0.4, b.hardness) : b.hardness, stroke.heal ? 1 : b.opacity, (g, x0, y0, size) => {
    g.drawImage(s.orig, x0 - off.x, y0 - off.y, size, size, 0, 0, size, size);
  });
}

function cloneMove(ctx: ToolPointerContext) {
  const layer = ctx.layer;
  if (layer && alignedOff?.layerId === layer.id) hoverLocalOff = alignedOff.off;
  if (!ctx.isDown || !stroke) return;
  stroke.last = PixelStroke.walk(stroke.last, ctx.local, Math.max(0.5, stroke.r * 0.18), cloneDab);
  stroke.s.refresh();
}

async function cloneUp() {
  const st = stroke; stroke = null;
  if (!st) return;
  if (st.heal) healStroke(st.s, st.r);
  await st.s.commit(st.heal ? 'Pincel corrector' : 'Tampón de clonar');
}

function drawSource(g: CanvasRenderingContext2D, v: { toScreen(p: Point): Point; hover: Point | null; zoom: number }) {
  const s = useEditor.getState();
  const layer = s.doc?.layers.find((l) => l.id === s.doc?.activeLayerId) as Layer | undefined;
  let src: Point | null = toolSettings().cloneSource;
  if (layer && v.hover && hoverLocalOff && alignedOff?.layerId === layer.id) {
    // origen que sigue al cursor (modo alineado)
    const local = docToLocal(layer, v.hover);
    src = localToDoc(layer, { x: local.x - hoverLocalOff.x, y: local.y - hoverLocalOff.y });
  }
  if (!src) return;
  const q = v.toScreen(src);
  const r = Math.max(4, (s.brush.size / 2) * v.zoom);
  g.save();
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3;
  g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.moveTo(q.x - 6, q.y); g.lineTo(q.x + 6, q.y); g.moveTo(q.x, q.y - 6); g.lineTo(q.x, q.y + 6); g.stroke();
  g.strokeStyle = '#7fe3a0'; g.lineWidth = 1.2; g.setLineDash([3, 3]);
  g.stroke();
  g.restore();
}


function CloneOptions({ heal }: { heal?: boolean }) {
  const aligned = useToolSettings((s) => s.cloneAligned);
  const source = useToolSettings((s) => s.cloneSource);
  const set = useToolSettings((s) => s.set);
  return (
    <>
      <BrushControls opacity={!heal} />
      <Check label="Alineado" checked={aligned} onChange={(cloneAligned) => set({ cloneAligned })}
        title="El origen se mueve con el pincel y mantiene la distancia entre pinceladas" />
      <span className={source ? 'muted' : 'opt-warn'}>{source ? 'Alt+clic: cambiar origen' : 'Alt+clic para fijar el origen'}</span>
    </>
  );
}

registerTool({
  id: 'clone', label: 'Tampón de clonar', icon: 'stamp', shortcut: 'S', group: 'retouch', order: 70, cursor: 'none', brushRadius,
  hint: 'Copia una zona de la imagen sobre otra (Alt+clic elige el origen).',
  help: {
    what: 'Pinta con píxeles copiados de otra parte de la foto. Sirve para borrar objetos, cables o manchas cubriéndolos con una zona limpia.',
    steps: ['Mantén Alt y haz clic en la zona limpia que quieres copiar.', 'Pinta sobre lo que quieres tapar.', 'Con «Alineado» el origen acompaña al pincel; desactívalo para repetir siempre desde el mismo punto.'],
    tip: 'Cambia a menudo el origen para que no se noten patrones repetidos. Si hay selección, sólo pinta dentro.',
  },
  Options: () => <CloneOptions />,
  onPointerDown: (ctx) => cloneDown(ctx, false),
  onPointerMove: cloneMove,
  onPointerUp: () => { void cloneUp(); },
  onCancel() { stroke?.s.cancel(); stroke = null; },
  drawOverlay: drawSource,
});

registerTool({
  id: 'heal', label: 'Pincel corrector', icon: 'heal', shortcut: 'J', group: 'retouch', order: 71, cursor: 'none', brushRadius,
  hint: 'Como el tampón, pero funde la textura con el color y la luz del entorno.',
  help: {
    what: 'Copia la textura del origen y, al soltar, la adapta al color y la iluminación de alrededor. Ideal para granos, arrugas y manchas en piel o cielos.',
    steps: ['Alt+clic en una zona con textura parecida.', 'Pinta sobre el defecto cubriéndolo por completo.', 'Al soltar, el retoque se funde con su entorno.'],
    tip: 'Pinceladas cortas y un pincel algo mayor que el defecto dan los resultados más naturales.',
  },
  Options: () => <CloneOptions heal />,
  onPointerDown: (ctx) => cloneDown(ctx, true),
  onPointerMove: cloneMove,
  onPointerUp: () => { void cloneUp(); },
  onCancel() { stroke?.s.cancel(); stroke = null; },
  drawOverlay: drawSource,
});

/* ----------------------------------------- desenfoque / pixelado de zona */

let fx: { s: PixelStroke; last: Point; r: number; kind: 'blur' | 'pixelate'; amount: number } | null = null;
const fxAmountPx = (kind: 'blur' | 'pixelate', a: number, layer: Layer) =>
  (kind === 'blur' ? 1 + (a / 100) * 40 : 3 + (a / 100) * 60) / ((Math.abs(layer.scaleX) + Math.abs(layer.scaleY)) / 2 || 1);

function fxDab(p: Point) {
  if (!fx) return;
  const { s, r, kind, amount } = fx;
  const b = useEditor.getState().brush;
  s.dab(p, r, b.hardness, 1, (g, x0, y0, size) => g.drawImage(effectRegion(s.orig, kind, amount, x0, y0, size), 0, 0));
}

function FxOptions() {
  const kind = useToolSettings((s) => s.fxKind);
  const amount = useToolSettings((s) => s.fxAmount);
  const set = useToolSettings((s) => s.set);
  const has = useHasSelection();
  const toast = useUI((s) => s.toast);
  const apply = () => {
    const s = useEditor.getState();
    const layer = s.doc?.layers.find((l) => l.id === s.doc?.activeLayerId);
    if (!layer || layer.kind !== 'image' || !layer.bitmap) { toast('Selecciona una capa de imagen'); return; }
    if (layer.locked) { toast('La capa está bloqueada'); return; }
    void applyEffectToLayer(layer, kind, fxAmountPx(kind, amount, layer));
  };
  return (
    <>
      <Segmented label="Efecto" value={kind} onChange={(fxKind) => set({ fxKind })} options={[
        { value: 'blur', label: 'Desenfocar', title: 'Difumina la zona' },
        { value: 'pixelate', label: 'Pixelar', title: 'Cuadrícula de mosaico (anonimizar caras o matrículas)' },
      ]} />
      <OptRange label="Intensidad" min={1} max={100} value={amount} unit="%" onChange={(fxAmount) => set({ fxAmount })} />
      <BrushControls />
      <button type="button" className="chip" onClick={apply} title="Aplica el efecto de una vez a la selección (o a toda la capa si no hay selección)">
        Aplicar a {has ? 'la selección' : 'toda la capa'}
      </button>
    </>
  );
}

registerTool({
  id: 'blur-zone', label: 'Desenfocar / pixelar zona', icon: 'blurZone', shortcut: 'U', group: 'retouch', order: 72, cursor: 'none', brushRadius,
  hint: 'Difumina o pixela partes de la foto (caras, matrículas, datos).',
  help: {
    what: 'Pinta para desenfocar o pixelar sólo donde pasas el pincel, o aplica el efecto de golpe a toda la selección.',
    steps: ['Elige Desenfocar o Pixelar y la intensidad.', 'Pinta sobre la zona, o selecciónala y pulsa «Aplicar a la selección».', 'Ctrl+Z deshace cada pincelada.'],
    tip: 'Para anonimizar de verdad usa Pixelar con intensidad alta: el desenfoque suave a veces se puede revertir.',
  },
  Options: FxOptions,
  onPointerDown(ctx) {
    const layer = editableImageLayer(ctx);
    if (!layer) return;
    const set = toolSettings();
    const s = new PixelStroke(layer);
    fx = { s, last: ctx.local, r: localRadius(layer, brushRadius()), kind: set.fxKind, amount: fxAmountPx(set.fxKind, set.fxAmount, layer) };
    fxDab(ctx.local);
    s.refresh();
  },
  onPointerMove(ctx) {
    if (!ctx.isDown || !fx) return;
    fx.last = PixelStroke.walk(fx.last, ctx.local, Math.max(0.5, fx.r * 0.25), fxDab);
    fx.s.refresh();
  },
  onPointerUp() { const f = fx; fx = null; if (f) void f.s.commit(f.kind === 'blur' ? 'Desenfocar zona' : 'Pixelar zona'); },
  onCancel() { fx?.s.cancel(); fx = null; },
});

/* ----------------------------------------------------------------- licuar */

let liq: { s: LiquifySession; last: Point; r: number; mode: LiquifyMode; strength: number; timer: number } | null = null;

function LiquifyOptions() {
  const mode = useToolSettings((s) => s.liqMode);
  const pressure = useToolSettings((s) => s.liqPressure);
  const set = useToolSettings((s) => s.set);
  return (
    <>
      <Segmented label="Modo de licuar" value={mode} onChange={(liqMode) => set({ liqMode })} options={[
        { value: 'push', label: 'Empujar', title: 'Desplaza los píxeles en la dirección del trazo' },
        { value: 'bloat', label: 'Hinchar', title: 'Agranda lo que hay bajo el pincel (mantén pulsado)' },
        { value: 'pucker', label: 'Contraer', title: 'Encoge lo que hay bajo el pincel (mantén pulsado)' },
        { value: 'restore', label: 'Reconstruir', title: 'Devuelve la zona a su forma original en esta pincelada' },
      ]} />
      <BrushControls hardness={false} />
      <OptRange label="Presión" min={1} max={100} value={pressure} unit="%" onChange={(liqPressure) => set({ liqPressure })} />
    </>
  );
}

registerTool({
  id: 'liquify', label: 'Licuar', icon: 'liquify', shortcut: 'Y', group: 'retouch', order: 73, cursor: 'none', brushRadius,
  hint: 'Deforma la imagen como si fuera líquida: empujar, hinchar o contraer.',
  help: {
    what: 'Desplaza los píxeles con el pincel para corregir formas: afinar una silueta, agrandar ojos o enderezar un borde.',
    steps: ['Elige Empujar, Hinchar o Contraer.', 'Empujar: arrastra en la dirección deseada. Hinchar/Contraer: mantén pulsado sobre la zona.', 'Usa poca presión y varias pasadas suaves.'],
    tip: 'Un pincel más grande que la zona a deformar evita ondas raras. Ctrl+Z deshace cada pasada.',
  },
  Options: LiquifyOptions,
  onPointerDown(ctx) {
    const layer = editableImageLayer(ctx);
    if (!layer) return;
    const set = toolSettings();
    const pen = (ctx.event as PointerEvent).pointerType === 'pen' ? Math.max(0.1, ctx.pressure) : 1;
    const s = new LiquifySession(layer);
    const st = { s, last: ctx.local, r: localRadius(layer, brushRadius()), mode: set.liqMode, strength: (set.liqPressure / 100) * pen, timer: 0 };
    liq = st;
    if (st.mode !== 'push') {
      st.s.dab(st.mode, st.last, st.last, st.r, st.strength * 0.5);
      st.timer = window.setInterval(() => { if (liq === st) st.s.dab(st.mode, st.last, st.last, st.r, st.strength * 0.5); }, 40);
    }
  },
  onPointerMove(ctx) {
    if (!ctx.isDown || !liq) return;
    const l = liq;
    if (l.mode === 'push') {
      let prev = l.last;
      l.last = PixelStroke.walk(l.last, ctx.local, Math.max(1, l.r * 0.12), (p) => { l.s.dab('push', p, prev, l.r, l.strength); prev = p; });
    } else {
      PixelStroke.walk(l.last, ctx.local, Math.max(1, l.r * 0.2), (p) => l.s.dab(l.mode, p, p, l.r, l.strength * 0.5));
      l.last = ctx.local;
    }
  },
  onPointerUp() {
    const l = liq; liq = null;
    if (!l) return;
    clearInterval(l.timer);
    void l.s.stroke.commit('Licuar');
  },
  onCancel() { if (liq) { clearInterval(liq.timer); liq.s.stroke.cancel(); liq = null; } },
});
