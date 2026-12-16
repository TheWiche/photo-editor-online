import { isValidElement, useEffect, useRef, useState } from 'react';
import { useEditor } from '../core/store';
import { GROUP_LABELS, useToolList, type ToolDef } from '../core/toolRegistry';
import { Icon, isIconName } from './icons';
import { Kbd, Tooltip } from './Tooltip';
import './tools';

/** Icono de una herramienta del registro: nombre conocido, trazado SVG o elemento React. */
export function ToolIcon({ def, size = 20 }: { def: ToolDef; size?: number }) {
  if (isValidElement(def.icon)) return def.icon;
  const name = def.icon as string;
  return isIconName(name) ? <Icon name={name} size={size} /> : <Icon path={name} size={size} />;
}

interface Group { id: string; tools: ToolDef[] }

function groupTools(list: ToolDef[]): Group[] {
  const groups: Group[] = [];
  for (const t of list) {
    const gid = t.group ?? t.id;
    let g = groups.find((x) => x.id === gid);
    if (!g) { g = { id: gid, tools: [] }; groups.push(g); }
    g.tools.push(t);
  }
  return groups;
}

const lastUsed: Record<string, string> = {};

function GroupButton({ group, current, hasDoc }: { group: Group; current: string; hasDoc: boolean }) {
  const setTool = useEditor((s) => s.setTool);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const activeInGroup = group.tools.find((t) => t.id === current);
  if (activeInGroup) lastUsed[group.id] = activeInGroup.id;
  const shown = activeInGroup ?? group.tools.find((t) => t.id === lastUsed[group.id]) ?? group.tools[0];
  const on = !!activeInGroup;
  const multi = group.tools.length > 1;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>('.tool-flyout button')?.focus());
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [open]);

  const disabled = !hasDoc && shown.id !== 'hand';
  const desc = multi ? <>{shown.hint}<br /><span className="muted">Mantén pulsado o clic derecho: {group.tools.length} herramientas de {GROUP_LABELS[group.id]?.toLowerCase() ?? 'este grupo'}.</span></> : shown.hint;
  return (
    <div className="tool-group" ref={root}>
      <Tooltip title={shown.label} desc={desc} shortcut={shown.shortcut} side="right">
        <button type="button" className={`tool-btn ${on ? 'is-on' : ''}`} aria-pressed={on}
          aria-label={`${shown.label}${shown.shortcut ? ` (${shown.shortcut})` : ''}`} aria-keyshortcuts={shown.shortcut}
          aria-haspopup={multi ? 'menu' : undefined} aria-expanded={multi ? open : undefined}
          disabled={disabled} data-tool={shown.id}
          onClick={() => setTool(shown.id)}
          onContextMenu={(e) => { if (multi) { e.preventDefault(); setOpen(true); } }}
          onPointerDown={() => { if (multi) { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(true), 450); } }}
          onPointerUp={() => window.clearTimeout(timer.current)} onPointerLeave={() => window.clearTimeout(timer.current)}
          onKeyDown={(e) => { if (multi && (e.key === 'ArrowRight' || e.key === 'ArrowDown')) { e.preventDefault(); setOpen(true); } }}>
          <ToolIcon def={shown} />
          {multi && <span className="tool-corner" aria-hidden="true" />}
        </button>
      </Tooltip>
      {open && (
        <div className="tool-flyout" role="menu" aria-label={GROUP_LABELS[group.id] ?? group.id}>
          <div className="tool-flyout-title">{GROUP_LABELS[group.id] ?? group.tools[0].label}</div>
          {group.tools.map((t) => (
            <button key={t.id} type="button" role="menuitemradio" aria-checked={t.id === current} disabled={!hasDoc && t.id !== 'hand'}
              className={t.id === current ? 'is-on' : ''} data-tool={t.id}
              onClick={() => { setTool(t.id); setOpen(false); }}>
              <ToolIcon def={t} size={16} />
              <span className="tool-flyout-label"><strong>{t.label}</strong><small>{t.hint}</small></span>
              {t.shortcut && <Kbd keys={t.shortcut} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Barra de herramientas izquierda (horizontal en móvil). Se construye desde el registro de herramientas. */
export function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const tempHand = useEditor((s) => s.tempHand);
  const color = useEditor((s) => s.color);
  const setColor = useEditor((s) => s.setColor);
  const hasDoc = useEditor((s) => !!s.doc);
  const tools = useToolList();
  const current = tempHand ? 'hand' : tool;

  return (
    <nav className="toolbar" aria-label="Herramientas" data-tour="toolbar">
      <div className="toolbar-tools" role="toolbar" aria-orientation="vertical" aria-label="Herramientas de edición">
        {groupTools(tools).map((g) => <GroupButton key={g.id} group={g} current={current} hasDoc={hasDoc} />)}
      </div>
      <Tooltip title="Color activo" desc="Color del pincel y del texto. Haz clic para elegir otro o usa el cuentagotas (I)." side="right">
        <label className="color-well" style={{ background: color }}>
          <span className="sr-only">Color activo {color}</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </Tooltip>
    </nav>
  );
}
