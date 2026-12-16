/**
 * REGISTRO DE HERRAMIENTAS — para añadir herramientas al editor SIN editar Toolbar, ToolOptions,
 * atajos, «¿Qué hace?» ni CanvasView: todos ellos leen de aquí.
 *
 * Uso (p. ej. en src/ui/ext/miHerramienta.tsx, que se importa automáticamente, o en cualquier módulo cargado):
 *
 *   import { registerTool } from '../../core/toolRegistry';
 *   registerTool({
 *     id: 'ai-click', label: 'Clic de IA', icon: 'sparkles',      // nombre de src/ui/icons.tsx o datos de <path d="…">
 *     shortcut: 'Shift+A', cursor: 'crosshair', group: 'ai', order: 80,
 *     hint: 'Selecciona un objeto con un clic.',                    // tooltip (1 frase)
 *     help: { what: 'Explicación para «¿Qué hace?»', steps: ['Paso 1', 'Paso 2'], tip: 'Consejo' },
 *     Options: MisOpciones,                                         // componente para la barra de opciones (opcional)
 *     onPointerDown(ctx) { ctx.p /* punto en px de documento *\/; ctx.layer; ctx.selection; ctx.zoom },
 *     onPointerMove(ctx) { if (ctx.isDown) … },                     // también se llama al pasar el ratón (isDown=false)
 *     onPointerUp(ctx) { … },
 *     drawOverlay(g, view) { g.strokeRect(…view.toScreen(p)…) },    // dibuja sobre el visor (px de pantalla CSS)
 *   });
 *
 * ToolPointerContext (ctx): p (documento), screen (visor), local (en la capa activa), event, pressure,
 *   shift/alt/mod, isDown, doc, layer (activa), selection (ImageBitmap|null), view {zoom,panX,panY}, zoom,
 *   toLocal(p, layer?), toScreen(p), composite() (lienzo aplanado a tamaño de documento),
 *   requestRedraw(), setCursor(css), toast(texto, tipo).
 * OverlayView (view): t, zoom, toScreen, toDoc, hover (doc|null), hoverScreen, doc, composite(), time (ms).
 * Opcionales: brushRadius() (dibuja el círculo de pincel), onActivate/onDeactivate, onDoubleClick,
 *   onKeyDown(e) → true si lo gestiona (Intro/Esc/Retroceso antes que los atajos globales), onCancel,
 *   drawImage(g, view, comp) → true para sustituir el dibujo de la imagen (vistas previas).
 * Las herramientas que modifican la imagen deben usar useEditor (replaceLayerBitmap, setLayerMask,
 * applyState…) para que quede en el historial, y respetar la selección (src/core/selection.ts).
 */
import { useSyncExternalStore, type ComponentType, type ReactElement } from 'react';
import type { DocumentState, Layer } from './contracts';
import type { Point, ViewState } from './defaults';
import type { AnyCanvas, ViewTransform } from './render';

export interface ToolHelp { what: string; steps: string[]; tip?: string }

export interface ToolPointerContext {
  p: Point;
  screen: Point;
  /** Punto en coordenadas locales de la capa activa (o = p si no hay capa). */
  local: Point;
  event: PointerEvent | MouseEvent;
  pressure: number;
  shift: boolean; alt: boolean; mod: boolean;
  /** true entre pointerdown y pointerup. */
  isDown: boolean;
  doc: DocumentState;
  layer: Layer | null;
  selection: ImageBitmap | null;
  view: ViewState;
  zoom: number;
  toLocal(p: Point, layer?: Layer): Point;
  toScreen(p: Point): Point;
  composite(): AnyCanvas | null;
  requestRedraw(): void;
  setCursor(css: string): void;
  toast(text: string, kind?: 'info' | 'success' | 'error'): void;
}

export interface OverlayView {
  t: ViewTransform;
  zoom: number;
  toScreen(p: Point): Point;
  toDoc(p: Point): Point;
  hover: Point | null;
  hoverScreen: Point | null;
  doc: DocumentState;
  composite(): AnyCanvas | null;
  time: number;
}

export interface ToolDef {
  id: string;
  label: string;
  /** Nombre de icono de src/ui/icons.tsx, datos SVG de un <path d> (24×24) o un elemento React. */
  icon: string | ReactElement;
  shortcut?: string;
  cursor?: string | ((p: Point | null) => string);
  hint: string;
  help: ToolHelp | string;
  Options?: ComponentType;
  /** Herramientas del mismo grupo comparten botón (con menú desplegable). */
  group?: string;
  order?: number;
  /** Radio del pincel en px de documento: el visor dibuja el círculo. */
  brushRadius?: () => number;
  onActivate?(): void;
  onDeactivate?(): void;
  onPointerDown?(ctx: ToolPointerContext): void;
  onPointerMove?(ctx: ToolPointerContext): void;
  onPointerUp?(ctx: ToolPointerContext): void;
  onDoubleClick?(ctx: ToolPointerContext): void;
  onCancel?(): void;
  onKeyDown?(e: KeyboardEvent): boolean | void;
  drawOverlay?(g: CanvasRenderingContext2D, view: OverlayView): void;
  drawImage?(g: CanvasRenderingContext2D, view: OverlayView, comp: AnyCanvas): boolean;
  /** Herramienta integrada cuya interacción vive en CanvasView (no la uses en herramientas externas). */
  builtin?: boolean;
}

const tools = new Map<string, ToolDef>();
const listeners = new Set<() => void>();
let snapshot: ToolDef[] = [];

function emit() {
  snapshot = [...tools.values()].sort((a, b) => (a.order ?? 80) - (b.order ?? 80));
  listeners.forEach((l) => l());
}

/** Registra (o reemplaza) una herramienta. Devuelve la función para quitarla. */
export function registerTool(def: ToolDef): () => void {
  tools.set(def.id, def);
  emit();
  return () => { if (tools.get(def.id) === def) { tools.delete(def.id); emit(); } };
}

export const getTool = (id: string): ToolDef | undefined => tools.get(id);
export const listTools = (): ToolDef[] => snapshot;
export function subscribeTools(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function useToolList(): ToolDef[] { return useSyncExternalStore(subscribeTools, listTools, listTools); }

export function toolHelp(def: ToolDef | undefined): ToolHelp {
  if (!def) return { what: '', steps: [] };
  return typeof def.help === 'string' ? { what: def.help, steps: [] } : def.help;
}

/** Normaliza «shift+m», «M», «Shift+M» → «Shift+M». */
export function normShortcut(s: string): string {
  const parts = s.split('+').map((p) => p.trim()).filter(Boolean);
  const key = parts.pop() ?? '';
  const mods = parts.map((m) => m.toLowerCase());
  return `${mods.includes('ctrl') ? 'Ctrl+' : ''}${mods.includes('alt') ? 'Alt+' : ''}${mods.includes('shift') ? 'Shift+' : ''}${key.length === 1 ? key.toUpperCase() : key}`;
}
export function findToolByShortcut(combo: string): ToolDef | undefined {
  const n = normShortcut(combo);
  return snapshot.find((t) => t.shortcut && normShortcut(t.shortcut) === n);
}

/* --------------------------- puente con el visor (lo rellena CanvasView) */

let redraw: () => void = () => {};
let compositeFn: () => AnyCanvas | null = () => null;
export function _bindViewport(r: () => void, c: () => AnyCanvas | null) { redraw = r; compositeFn = c; }
/** Pide redibujar el visor (p. ej. tras cambiar opciones de una herramienta con vista previa). */
export const requestToolRedraw = () => redraw();
/** Composición actual del documento (resolución completa). */
export const getComposite = () => compositeFn();

export const GROUP_LABELS: Record<string, string> = {
  move: 'Mover', select: 'Selección', smart: 'Selección inteligente', crop: 'Recorte y geometría', text: 'Texto',
  paint: 'Pintura', retouch: 'Retoque', eyedropper: 'Cuentagotas', hand: 'Mano', ai: 'IA',
};
