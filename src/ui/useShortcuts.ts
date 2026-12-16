import { useEffect } from 'react';
import { getSelection } from '../core/selection';
import { copySelectionToLayer, deleteSelection, deselect, featherSelection, invertSelection, reselect, selectAll } from '../core/selectionOps';
import { selectActiveLayer, useEditor } from '../core/store';
import { findToolByShortcut, getTool, listTools } from '../core/toolRegistry';
import { pickFiles } from './files';
import { useUI } from './uiStore';

/** Atajos generales (los de herramientas salen del registro: ver getShortcuts). */
export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: 'Espacio', action: 'Mano temporal (mantener)' },
  { keys: 'Ctrl+A', action: 'Seleccionar todo' }, { keys: 'Ctrl+D', action: 'Deseleccionar' },
  { keys: 'Ctrl+Shift+D', action: 'Volver a seleccionar' }, { keys: 'Ctrl+Shift+I', action: 'Invertir selección' },
  { keys: 'Shift+F6', action: 'Plumar selección (10 px)' }, { keys: 'Ctrl+J', action: 'Duplicar capa · con selección: copiar a capa nueva' },
  { keys: 'Alt+clic', action: 'Tampón/corrector: fijar origen' },
  { keys: 'Ctrl+Z', action: 'Deshacer' }, { keys: 'Ctrl+Shift+Z', action: 'Rehacer' }, { keys: 'Ctrl+S', action: 'Exportar' },
  { keys: 'Ctrl+O', action: 'Abrir imagen' }, { keys: 'Ctrl+0', action: 'Ajustar a pantalla' }, { keys: 'Ctrl+1', action: 'Zoom 100 %' },
  { keys: '+ / −', action: 'Acercar / alejar' }, { keys: '[ / ]', action: 'Tamaño del pincel' }, { keys: 'Flechas', action: 'Mover capa 1 px (Mayús: 10 px)' },
  { keys: 'Intro', action: 'Aplicar recorte, enderezado o perspectiva' }, { keys: 'Supr', action: 'Borrar selección · sin selección: eliminar capa' }, { keys: '?', action: 'Ver atajos' },
];

/** Atajos de todas las herramientas registradas + los generales. */
export function getShortcuts(): { keys: string; action: string }[] {
  return [...listTools().filter((t) => t.shortcut).map((t) => ({ keys: t.shortcut!, action: t.label })), ...SHORTCUTS];
}

function isTyping(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t) return false;
  if (t.isContentEditable) return true;
  if (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  if (t.tagName === 'INPUT') {
    const type = (t as HTMLInputElement).type;
    return !['range', 'checkbox', 'radio', 'button', 'color'].includes(type);
  }
  return false;
}

/** Atajos de teclado globales. */
export function useShortcuts() {
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      const ui = useUI.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (ui.tourOpen) return;

      // Atajos con modificador funcionan incluso escribiendo (salvo deshacer nativo en campos).
      if (mod) {
        if (k === 's') { e.preventDefault(); if (s.doc) ui.openDialog('export'); return; }
        if (k === 'o') { e.preventDefault(); pickFiles('new'); return; }
        if (isTyping(e.target)) return;
        if (s.doc && k === 'a') { e.preventDefault(); selectAll(); return; }
        if (s.doc && k === 'd' && e.shiftKey) { e.preventDefault(); reselect(); return; }
        if (s.doc && k === 'd') { e.preventDefault(); deselect(); return; }
        if (s.doc && k === 'i' && e.shiftKey) { e.preventDefault(); invertSelection(); return; }
        if (k === 'j' && getSelection()) {
          e.preventDefault();
          void copySelectionToLayer(e.shiftKey).then((ok) => { if (!ok) ui.toast('No hay píxeles seleccionados en la capa activa'); });
          return;
        }
        if (k === 'z' && e.shiftKey) { e.preventDefault(); s.redo(); return; }
        if (k === 'z') { e.preventDefault(); s.undo(); return; }
        if (k === 'y') { e.preventDefault(); s.redo(); return; }
        if (k === '0') { e.preventDefault(); s.fitToScreen(); return; }
        if (k === '1') { e.preventDefault(); s.zoomTo(1); return; }
        if (k === '=' || k === '+') { e.preventDefault(); s.zoomBy(1.25); return; }
        if (k === '-') { e.preventDefault(); s.zoomBy(0.8); return; }
        if (k === 'j' && s.doc?.activeLayerId) { e.preventDefault(); s.duplicateLayer(s.doc.activeLayerId); return; }
        return;
      }
      if (isTyping(e.target) || e.altKey) return;
      if (ui.dialog) return;
      const toolDef = getTool(s.tool);
      if (toolDef?.onKeyDown && toolDef.onKeyDown(e)) { e.preventDefault(); return; }
      if (e.key === 'F6' && e.shiftKey && getSelection()) { e.preventDefault(); featherSelection(10); ui.toast('Selección plumada 10 px'); return; }

      if (e.code === 'Space') {
        if ((e.target as HTMLElement)?.tagName === 'BUTTON') return;
        e.preventDefault();
        s.setTempHand(true);
        return;
      }
      if (k === '?') { ui.openDialog('shortcuts'); return; }
      if (e.key.length === 1 && /[a-z]/i.test(e.key) && !e.repeat) {
        const t = findToolByShortcut(`${e.shiftKey ? 'Shift+' : ''}${e.key.toUpperCase()}`);
        if (t) { if (s.doc || t.id === 'hand') s.setTool(t.id); return; }
      }
      if (k === '+' || k === '=') { s.zoomBy(1.25); return; }
      if (k === '-') { s.zoomBy(0.8); return; }
      if (k === '[') { s.setBrush({ size: Math.max(1, Math.round(s.brush.size / 1.2)) }); return; }
      if (k === ']') { s.setBrush({ size: Math.min(1000, Math.round(s.brush.size * 1.2) + 1) }); return; }
      if (k === 'enter' && s.tool === 'crop') { e.preventDefault(); s.applyCrop(); return; }
      if (k === 'escape' && s.tool === 'crop') { s.setTool('move'); return; }
      const active = selectActiveLayer(s);
      if ((k === 'delete' || k === 'backspace') && active && getSelection()) {
        e.preventDefault(); void deleteSelection(); return;
      }
      if ((k === 'delete' || k === 'backspace') && active && s.doc && s.doc.layers.length > 1) {
        e.preventDefault(); s.removeLayer(active.id); return;
      }
      if (k.startsWith('arrow') && active && !active.locked && s.doc) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0;
        const dy = k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0;
        s.updateLayer(active.id, { x: active.x + dx, y: active.y + dy }, { label: 'Mover capa', coalesce: `nudge:${active.id}` });
      }
    };
    const onUp = (e: KeyboardEvent) => { if (e.code === 'Space') useEditor.getState().setTempHand(false); };
    const onBlur = () => useEditor.getState().setTempHand(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
}
