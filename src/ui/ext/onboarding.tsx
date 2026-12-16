/**
 * PREÁMBULO DE PRIMERA VEZ. Se muestra una sola vez (flag en localStorage) ANTES del tour guiado;
 * al cerrarse dispara `window` 'onboarding:done' y, si el tour aún no se hizo, lo arranca.
 * Se puede reabrir desde el menú «IA» → «Introducción a la IA local».
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import type { UiExtension } from '../extensions';
import { isTourDone, useUI } from '../uiStore';
import { MODULES, ORT_RUNTIME_MB } from '../../ai/registry';
import { installMany } from '../../ai/client';
import { openModuleHub } from '../../ai/status';
import { fmtMB, ONBOARDING_DONE_EVENT, onboardingChannel } from '../../ai/uiBus';
import './onboarding.css';

export const ONBOARDING_KEY = 'estudio-foto:preambulo-visto';

function seen(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) !== null;
  } catch {
    return true; // sin almacenamiento: no molestar en cada visita
  }
}
function markSeen() {
  try {
    localStorage.setItem(ONBOARDING_KEY, new Date().toISOString());
  } catch {
    /* ignorar */
  }
}

// ------------------------------------------------------------------ ilustraciones (SVG en línea)

const Ill = ({ children, label }: { children: ReactNode; label: string }) => (
  <svg viewBox="0 0 120 80" className="ob-ill" role="img" aria-label={label}>{children}</svg>
);

/** Escena base: cielo, montaña y una persona. */
function Scene({ person = true, blurBg = false, id }: { person?: boolean; blurBg?: boolean; id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6fa8ff" /><stop offset="1" stopColor="#c7dbff" /></linearGradient>
        <filter id={`bl-${id}`}><feGaussianBlur stdDeviation="2.2" /></filter>
      </defs>
      <g filter={blurBg ? `url(#bl-${id})` : undefined}>
        <rect width="120" height="80" fill={`url(#sky-${id})`} />
        <circle cx="95" cy="18" r="7" fill="#fff6c2" />
        <path d="M0 62 L28 34 L48 52 L70 28 L120 66 L120 80 L0 80Z" fill="#4c7a5a" />
        <path d="M0 70 L120 64 L120 80 L0 80Z" fill="#3a5f46" />
      </g>
      {person && (
        <g>
          <circle cx="58" cy="36" r="9" fill="#f1c7a5" />
          <path d="M49 33 q9 -12 18 0 q-2 -10 -9 -10 q-8 0 -9 10z" fill="#3b2a22" />
          <path d="M40 80 q0 -26 18 -26 q18 0 18 26z" fill="#e2584d" />
        </g>
      )}
    </>
  );
}

const Checker = () => (
  <>
    <defs>
      <pattern id="ob-chk" width="10" height="10" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#3a3e49" /><rect width="5" height="5" fill="#4a4f5c" /><rect x="5" y="5" width="5" height="5" fill="#4a4f5c" />
      </pattern>
    </defs>
    <rect width="120" height="80" fill="url(#ob-chk)" />
  </>
);

function BeforeAfter({ before, after, label }: { before: ReactNode; after: ReactNode; label: string }) {
  return (
    <div className="ob-ba">
      <div><Ill label={`${label}: antes`}>{before}</Ill><span>Antes</span></div>
      <Icon name="chevronDown" size={16} className="ob-ba-arrow" />
      <div><Ill label={`${label}: después`}>{after}</Ill><span>Después</span></div>
    </div>
  );
}

interface ModuleExample { title: string; text: string; size: string; before: ReactNode; after: ReactNode }

const EXAMPLES: ModuleExample[] = [
  {
    title: 'Quitar fondo', size: '~44 MB', text: 'Deja solo a la persona u objeto, con fondo transparente.',
    before: <Scene id="rb1" />,
    after: <><Checker /><g><circle cx="58" cy="36" r="9" fill="#f1c7a5" /><path d="M49 33 q9 -12 18 0 q-2 -10 -9 -10 q-8 0 -9 10z" fill="#3b2a22" /><path d="M40 80 q0 -26 18 -26 q18 0 18 26z" fill="#e2584d" /></g></>,
  },
  {
    title: 'Modo retrato', size: '~27 MB', text: 'Calcula la distancia de cada zona y desenfoca el fondo como una cámara réflex.',
    before: <Scene id="pr1" />,
    after: <Scene id="pr2" blurBg />,
  },
  {
    title: 'Ampliar ×2 / ×4', size: '~43 MB', text: 'Agranda fotos pequeñas reconstruyendo detalle.',
    before: <g shapeRendering="crispEdges">{Array.from({ length: 48 }, (_, i) => <rect key={i} x={(i % 8) * 15} y={Math.floor(i / 8) * 13.4} width="15" height="13.4" fill={`hsl(${210 + (i % 8) * 6} 60% ${40 + Math.floor(i / 8) * 7 + ((i * 7) % 5)}%)`} />)}</g>,
    after: <><rect width="120" height="80" fill="#5b8fd9" /><circle cx="60" cy="40" r="22" fill="#9cc2f5" /><circle cx="60" cy="40" r="11" fill="#e5f0ff" /></>,
  },
  {
    title: 'Borrador mágico', size: '~208 MB', text: 'Pinta encima de algo que sobra y la IA rellena el hueco.',
    before: <><Scene id="in1" person={false} /><rect x="76" y="40" width="4" height="40" fill="#555" /><path d="M0 30 Q60 46 120 26" stroke="#222" strokeWidth="1.5" fill="none" /></>,
    after: <Scene id="in2" person={false} />,
  },
  {
    title: 'Selección inteligente', size: '~14 MB', text: 'Un clic sobre un objeto y su contorno queda seleccionado.',
    before: <><Scene id="sg1" /><circle cx="60" cy="62" r="3" fill="#fff" stroke="#000" /></>,
    after: <><Scene id="sg2" /><path d="M40 80 q0 -26 18 -26 q-12 -4 -9 -21 q9 -12 18 0 q3 17 -9 21 q18 0 18 26" fill="none" stroke="#fff" strokeWidth="1.6" strokeDasharray="3 2" /></>,
  },
  {
    title: 'Leer texto (OCR)', size: '~9 MB', text: 'Convierte el texto de un cartel o documento en texto copiable.',
    before: <><rect width="120" height="80" fill="#e9e3d6" /><rect x="18" y="16" width="84" height="48" rx="3" fill="#fff" stroke="#bbb" />{[24, 34, 44, 54].map((y, i) => <rect key={y} x="26" y={y} width={60 - i * 9} height="5" rx="2" fill="#555" />)}</>,
    after: <><rect width="120" height="80" fill="#1d2027" /><text x="14" y="30" fill="#e8eaef" fontSize="10" fontFamily="monospace">Abierto de</text><text x="14" y="46" fill="#e8eaef" fontSize="10" fontFamily="monospace">9:00 a 18:00</text><rect x="14" y="54" width="34" height="12" rx="3" fill="#4f8cff" /><text x="18" y="63" fill="#fff" fontSize="7">Copiar</text></>,
  },
];

// ------------------------------------------------------------------ pantallas

function totalAllMB(): number {
  return MODULES.reduce((a, m) => a + m.sizeByVariantMB.wasm, 0) + ORT_RUNTIME_MB * 2;
}

function Step1() {
  return (
    <div className="ob-step">
      <div className="ob-hero" aria-hidden="true">
        <svg viewBox="0 0 220 120" className="ob-hero-svg">
          <rect x="30" y="14" width="160" height="96" rx="10" fill="#21242c" stroke="#3a3f4b" />
          <rect x="30" y="14" width="160" height="16" rx="10" fill="#2a2e38" />
          <circle cx="42" cy="22" r="3" fill="#ff5f6d" /><circle cx="52" cy="22" r="3" fill="#e0a84a" /><circle cx="62" cy="22" r="3" fill="#3ccf8e" />
          <g transform="translate(70 40) scale(0.67)"><Scene id="hero" /></g>
          <g className="ob-lock"><rect x="160" y="70" width="34" height="28" rx="6" fill="#3ccf8e" /><path d="M168 70 v-7 a9 9 0 0 1 18 0 v7" stroke="#3ccf8e" strokeWidth="4" fill="none" /><circle cx="177" cy="83" r="3.5" fill="#14151a" /></g>
          <g className="ob-cloud"><path d="M8 40 a10 10 0 0 1 18 -6 a8 8 0 0 1 14 6 a7 7 0 0 1 -2 14 h-28 a7 7 0 0 1 -2 -14z" fill="#3a3f4b" /><path d="M6 30 L42 62" stroke="#ff5f6d" strokeWidth="4" strokeLinecap="round" /></g>
        </svg>
      </div>
      <h2 id="ob-title">Te damos la bienvenida a Estudio Foto</h2>
      <p className="ob-lead">Un editor de fotos completo que funciona <strong>dentro de tu navegador</strong>.</p>
      <ul className="ob-points">
        <li><Icon name="lock" size={16} /> <span><strong>Privado:</strong> tus fotos nunca se suben a ningún servidor. Todo se procesa en tu dispositivo.</span></li>
        <li><Icon name="check" size={16} /> <span><strong>Sin coste de servidor:</strong> no hay cuentas, ni cuotas, ni esperas en colas.</span></li>
        <li><Icon name="download" size={16} /> <span><strong>Funciona sin internet</strong> una vez abierto (puedes instalarlo como app).</span></li>
      </ul>
    </div>
  );
}

function Step2() {
  return (
    <div className="ob-step">
      <h2 id="ob-title">¿Qué son los «módulos de IA»?</h2>
      <p className="ob-lead">
        Son pequeños programas de inteligencia artificial que añaden superpoderes al editor. Cada uno hace <strong>una tarea</strong> y
        solo descargas los que quieras usar.
      </p>
      <div className="ob-examples">
        {EXAMPLES.map((e) => (
          <figure key={e.title} className="ob-example">
            <BeforeAfter before={e.before} after={e.after} label={e.title} />
            <figcaption><strong>{e.title}</strong> <span className="ob-size">{e.size}</span><br /><small>{e.text}</small></figcaption>
          </figure>
        ))}
      </div>
      <p className="ob-small">También hay «Describir imagen» (texto alternativo) y «Revisar contenido sensible», que solo informa.</p>
    </div>
  );
}

function Step3() {
  const items = [...MODULES].sort((a, b) => a.sizeByVariantMB.wasm - b.sizeByVariantMB.wasm);
  const max = Math.max(...items.map((m) => m.sizeByVariantMB.wasm));
  return (
    <div className="ob-step">
      <h2 id="ob-title">Se descargan una sola vez</h2>
      <div className="ob-flow" aria-hidden="true">
        <div className="ob-flow-item"><Icon name="download" size={22} /><span>Descargas el módulo<br /><small>solo la primera vez</small></span></div>
        <div className="ob-flow-arrow" />
        <div className="ob-flow-item"><Icon name="lock" size={22} /><span>Queda guardado<br /><small>en este dispositivo</small></span></div>
        <div className="ob-flow-arrow" />
        <div className="ob-flow-item"><Icon name="check" size={22} /><span>Funciona sin internet<br /><small>al reabrir la app</small></span></div>
      </div>
      <p className="ob-lead">
        La IA necesita sus «pesos» (lo que aprendió) para trabajar en tu equipo. Por eso se bajan una vez y se guardan en el almacenamiento
        del navegador; no se vuelven a descargar cada vez que abres la app.
      </p>
      <div className="ob-sizes" role="table" aria-label="Tamaño aproximado de cada módulo">
        {items.map((m) => (
          <div key={m.id} className="ob-size-row" role="row">
            <span role="cell">{m.nameEs}</span>
            <span role="cell" className="ob-size-bar"><span style={{ width: `${(m.sizeByVariantMB.wasm / max) * 100}%` }} /></span>
            <span role="cell" className="ob-size-mb">~{fmtMB(m.sizeByVariantMB.wasm)}</span>
          </div>
        ))}
      </div>
      <p className="ob-small">
        Además, la primera vez se descarga un <strong>motor de IA compartido</strong> (~{ORT_RUNTIME_MB} MB). Todos juntos ocupan ~{fmtMB(totalAllMB())};
        lo normal es instalar solo 1–3. Antes de cada descarga verás un aviso con el tamaño, el espacio libre y si estás con datos móviles.
      </p>
    </div>
  );
}

function Step4() {
  return (
    <div className="ob-step">
      <h2 id="ob-title">Tú decides qué se queda</h2>
      <div className="ob-mock" aria-hidden="true">
        <div className="ob-mock-head"><strong>Centro de módulos</strong><span className="ob-pill ob-pill--ok">Protegido</span></div>
        <div className="ob-mock-card"><span>Quitar fondo</span><span className="ob-pill ob-pill--ok">Instalado</span><span className="ob-mock-btn ob-mock-btn--danger">Eliminar</span></div>
        <div className="ob-mock-card"><span>Ampliar resolución</span><span className="ob-pill">No instalado</span><span className="ob-mock-btn">Descargar</span></div>
        <div className="ob-mock-meter"><span /></div>
      </div>
      <ul className="ob-points">
        <li><Icon name="sparkles" size={16} /> <span>Abre el <strong>Centro de módulos</strong> con el botón «Herramientas IA» o el menú «IA».</span></li>
        <li><Icon name="trash" size={16} /> <span><strong>Eliminar</strong> un módulo libera su espacio al instante; puedes volver a bajarlo cuando quieras.</span></li>
        <li><Icon name="lock" size={16} /> <span><strong>Proteger del borrado automático</strong> pide al navegador que no borre los modelos si el disco se llena.</span></li>
        <li><Icon name="info" size={16} /> <span>Si tu equipo tiene tarjeta gráfica compatible (WebGPU), la IA va mucho más rápida; si no, usa la CPU.</span></li>
      </ul>
    </div>
  );
}

function Step5({ onDownload, busy }: { onDownload: () => void; busy: boolean }) {
  return (
    <div className="ob-step">
      <h2 id="ob-title">¿Empezamos?</h2>
      <p className="ob-lead">El editor funciona perfectamente sin módulos. Si quieres probar la IA, te recomendamos empezar por uno ligero:</p>
      <div className="ob-reco">
        <div className="ob-reco-ill"><BeforeAfter before={EXAMPLES[0].before} after={EXAMPLES[0].after} label="Quitar fondo" /></div>
        <div className="ob-reco-text">
          <strong>Quitar fondo</strong> <span className="ob-badge">Recomendado</span>
          <p>~44 MB + motor compartido ~{ORT_RUNTIME_MB} MB. Recorta personas y productos con un clic.</p>
          <button type="button" className="btn" onClick={onDownload} disabled={busy}>
            {busy ? <><span className="spinner" aria-hidden="true" /> Descargando…</> : <><Icon name="download" size={15} /> Descargar ahora</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ overlay

const STEPS = 5;

function Onboarding() {
  const [open, setOpen] = useState(() => !seen());
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const pendingTour = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;

  // Abrir de nuevo desde el menú
  useEffect(() => onboardingChannel.on(() => { setI(0); setOpen(true); }), []);

  // Mientras el preámbulo está abierto, el tour guiado espera (se arranca al cerrar).
  useEffect(() => {
    const check = () => {
      if (openRef.current && useUI.getState().tourOpen) {
        pendingTour.current = true;
        useUI.setState({ tourOpen: false });
      }
    };
    check();
    return useUI.subscribe(check);
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => card.current?.focus());
  }, [open, i]);

  const finish = (then?: 'hub') => {
    markSeen();
    setOpen(false);
    openRef.current = false;
    try {
      window.dispatchEvent(new CustomEvent(ONBOARDING_DONE_EVENT, { detail: { then: then ?? null } }));
    } catch {
      /* ignorar */
    }
    const wantTour = pendingTour.current || !isTourDone();
    pendingTour.current = false;
    if (then === 'hub') {
      useUI.getState().openDialog('ai');
      openModuleHub('remove-bg');
    }
    if (!wantTour || isTourDone()) return;
    // El tour arranca cuando no haya ningún diálogo abierto (p. ej. tras cerrar el Centro de módulos).
    const start = () => {
      const ui = useUI.getState();
      if (ui.dialog === null && !ui.tourOpen && !isTourDone()) ui.startTour();
    };
    if (useUI.getState().dialog === null) setTimeout(start, 350);
    else {
      const off = useUI.subscribe((s) => {
        if (s.dialog === null) {
          off();
          setTimeout(start, 350);
        }
      });
    }
  };

  const download = async () => {
    setBusy(true);
    try {
      await installMany(['remove-bg']);
      useUI.getState().toast('«Quitar fondo» listo: funciona sin internet', 'success');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') useUI.getState().toast(`No se pudo descargar: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  const last = i === STEPS - 1;
  return (
    <div className="ob" role="presentation" onKeyDown={(e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(); }
      else if (e.key === 'ArrowRight' && !last) setI(i + 1);
      else if (e.key === 'ArrowLeft' && i > 0) setI(i - 1);
    }}>
      <div ref={card} className="ob-card" role="dialog" aria-modal="true" aria-labelledby="ob-title" tabIndex={-1}>
        <button type="button" className="icon-btn ob-close" onClick={() => finish()} aria-label="Cerrar introducción"><Icon name="x" /></button>
        <div className="ob-body" key={i}>
          {i === 0 && <Step1 />}
          {i === 1 && <Step2 />}
          {i === 2 && <Step3 />}
          {i === 3 && <Step4 />}
          {i === 4 && <Step5 onDownload={() => void download()} busy={busy} />}
        </div>
        <footer className="ob-foot">
          <div className="ob-dots" role="tablist" aria-label="Pantallas de la introducción">
            {Array.from({ length: STEPS }, (_, k) => (
              <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`Pantalla ${k + 1} de ${STEPS}`} className={k === i ? 'is-on' : ''} onClick={() => setI(k)} />
            ))}
          </div>
          <div className="ob-actions">
            {i === 0 ? (
              <>
                <button type="button" className="link-btn" onClick={() => finish()}>Saltar</button>
                <button type="button" className="btn btn-primary" onClick={() => setI(1)} data-testid="ob-start">Empezar <Icon name="chevronDown" size={14} style={{ transform: 'rotate(-90deg)' }} /></button>
              </>
            ) : last ? (
              <>
                <button type="button" className="btn" onClick={() => finish()} data-testid="ob-later">Más tarde</button>
                <button type="button" className="btn btn-primary" onClick={() => finish('hub')} data-testid="ob-choose"><Icon name="sparkles" size={15} /> Elegir módulos ahora</button>
              </>
            ) : (
              <>
                <button type="button" className="btn" onClick={() => setI(i - 1)}>Atrás</button>
                <button type="button" className="btn btn-primary" onClick={() => setI(i + 1)} data-testid="ob-next">Siguiente</button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

export default { overlays: [Onboarding] } satisfies UiExtension;
