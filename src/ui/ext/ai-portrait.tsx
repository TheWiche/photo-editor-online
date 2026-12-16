/**
 * «Modo retrato» (bokeh por profundidad) y «Efecto 3D» (parallax) + menú «IA».
 * Usa estimateDepth (módulo «Mapa de profundidad»); el resultado del retrato es una capa nueva.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Dialog, Segmented, Slider } from '../controls';
import { Icon } from '../icons';
import type { UiExtension } from '../extensions';
import { useUI } from '../uiStore';
import { useEditor } from '../../core/store';
import { estimateDepth, install } from '../../ai/client';
import { openOnboarding, openPortrait, portraitChannel, type PortraitMode } from '../../ai/uiBus';
import { activeImageLayer, addResultLayer, layerExists, type ImageLayer } from '../../ai/tools/editorBridge';
import {
  applyBokeh,
  DEFAULT_BOKEH,
  DEFAULT_PARALLAX,
  depthAt,
  parallaxFrame,
  parallaxOffset,
  prepareParallax,
  type BokehParams,
  type BokehShape,
  type ParallaxMotion,
  type ParallaxParams,
} from '../../ai/tools/portrait';
import { encodeGif } from '../../ai/tools/gif';
import { pickVideoMime, recordVideo } from '../../ai/tools/video';
import { runAiAction } from '../AiToolsPanel';
import './ai.css';

/** Mapas de profundidad ya calculados por imagen (se reutilizan al reabrir). */
const depthCache = new WeakMap<ImageBitmap, ImageBitmap>();

const PREVIEW_LONG = 720;
const isCancel = (e: unknown) => (e as Error)?.name === 'AbortError';

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

type Phase = { kind: 'idle' } | { kind: 'depth'; text: string } | { kind: 'ready' } | { kind: 'error'; text: string };

function PortraitDialog() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PortraitMode>('bokeh');
  const [layer, setLayer] = useState<ImageLayer | null>(null);
  const [depth, setDepth] = useState<ImageBitmap | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [params, setParams] = useState<BokehParams>(DEFAULT_BOKEH);
  const [px, setPx] = useState<ParallaxParams>(DEFAULT_PARALLAX);
  const [showDepth, setShowDepth] = useState(false);
  const [busy, setBusy] = useState<{ text: string; progress: number | null } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctlRef = useRef<AbortController | null>(null);
  const toast = useUI((s) => s.toast);

  // Abrir desde el panel IA o el menú
  useEffect(
    () =>
      portraitChannel.on((m) => {
        const l = activeImageLayer();
        if (!l) {
          useUI.getState().toast('Selecciona una capa de imagen primero.', 'error');
          return;
        }
        setMode(m);
        setLayer(l);
        setOpen(true);
      }),
    [],
  );

  // Calcular profundidad al abrir
  useEffect(() => {
    if (!open || !layer) return;
    const cached = depthCache.get(layer.bitmap);
    if (cached) {
      setDepth(cached);
      setPhase({ kind: 'ready' });
      return;
    }
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setDepth(null);
    (async () => {
      try {
        setPhase({ kind: 'depth', text: 'Preparando el módulo de profundidad…' });
        await install('depth', undefined, ctl.signal);
        setPhase({ kind: 'depth', text: 'Calculando la profundidad de la escena…' });
        const d = await estimateDepth(layer.bitmap, { signal: ctl.signal });
        depthCache.set(layer.bitmap, d);
        setDepth(d);
        setPhase({ kind: 'ready' });
      } catch (e) {
        if (isCancel(e)) {
          setOpen(false);
          return;
        }
        setPhase({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => ctl.abort();
  }, [open, layer]);

  const close = () => {
    ctlRef.current?.abort();
    setOpen(false);
    setBusy(null);
    setPhase({ kind: 'idle' });
  };

  // ---------------------------------------------------------------- vista previa del retrato
  const reqRef = useRef(0);
  const runningRef = useRef(false);
  const latestRef = useRef<BokehParams>(params);
  latestRef.current = params;

  const renderPreview = useCallback(async () => {
    if (!layer || !depth) return;
    const myReq = ++reqRef.current;
    if (runningRef.current) return; // al terminar, se relanza con los parámetros más recientes
    runningRef.current = true;
    setPreviewing(true);
    try {
      let done = 0;
      while (done !== reqRef.current) {
        done = reqRef.current;
        const p = latestRef.current;
        const bmp = await applyBokeh(layer.bitmap, depth, p, { outLong: PREVIEW_LONG, workLong: 560, samples: 44 });
        const c = canvasRef.current;
        if (c) {
          c.width = bmp.width;
          c.height = bmp.height;
          c.getContext('2d')?.drawImage(bmp, 0, 0);
        }
        bmp.close();
      }
    } catch (e) {
      if (!isCancel(e)) setPhase({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      runningRef.current = false;
      setPreviewing(false);
      void myReq;
    }
  }, [layer, depth]);

  useEffect(() => {
    if (!open || mode !== 'bokeh' || phase.kind !== 'ready' || !depth || !layer) return;
    if (showDepth) {
      const c = canvasRef.current;
      if (c) {
        const s = Math.min(1, PREVIEW_LONG / Math.max(depth.width, depth.height, layer.bitmap.width, layer.bitmap.height));
        c.width = Math.round(layer.bitmap.width * s);
        c.height = Math.round(layer.bitmap.height * s);
        c.getContext('2d')?.drawImage(depth, 0, 0, c.width, c.height);
      }
      return;
    }
    const t = setTimeout(() => void renderPreview(), 90);
    return () => clearTimeout(t);
  }, [open, mode, phase.kind, depth, layer, params, showDepth, renderPreview]);

  // ---------------------------------------------------------------- vista previa del 3D (animación)
  const pxRef = useRef(px);
  pxRef.current = px;
  useEffect(() => {
    if (!open || mode !== 'parallax' || phase.kind !== 'ready' || !depth || !layer) return;
    const prep = prepareParallax(layer.bitmap, depth, 560);
    const c = canvasRef.current;
    if (!c) return;
    c.width = prep.W;
    c.height = prep.H;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const out = new ImageData(prep.W, prep.H);
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const t = ((now - t0) / 2400) % 1;
      const p = pxRef.current;
      parallaxFrame(prep.img, prep.depth, out, parallaxOffset(p, t, Math.max(prep.W, prep.H)), p.pivot);
      ctx.putImageData(out, 0, 0);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [open, mode, phase.kind, depth, layer]);

  // ---------------------------------------------------------------- clic: punto de enfoque
  const onCanvasClick = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (phase.kind !== 'ready' || !depth) return;
    const r = e.currentTarget.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    if (mode === 'bokeh') setParams((p) => ({ ...p, focusX: fx, focusY: fy }));
    else {
      const prep = prepareParallax(depth, depth, 256);
      setPx((p) => ({ ...p, pivot: depthAt(prep.depth, prep.W, prep.H, fx, fy) }));
    }
  };

  // ---------------------------------------------------------------- acciones
  const applyPortrait = async () => {
    if (!layer || !depth) return;
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setBusy({ text: 'Aplicando el modo retrato a resolución completa…', progress: 0 });
    try {
      const out = await applyBokeh(layer.bitmap, depth, params, {
        workLong: 1400,
        samples: 80,
        signal: ctl.signal,
        onProgress: (f) => setBusy((b) => (b ? { ...b, progress: f } : b)),
      });
      if (!layerExists(layer.id)) throw new Error('La capa original ya no existe');
      addResultLayer(layer, out, `${layer.name} · retrato`, 'Modo retrato');
      toast('Modo retrato aplicado como capa nueva (Ctrl+Z para deshacer)', 'success');
      close();
    } catch (e) {
      if (!isCancel(e)) toast(`Modo retrato falló: ${e instanceof Error ? e.message : e}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportGif = async () => {
    if (!layer || !depth) return;
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setBusy({ text: 'Creando GIF…', progress: 0 });
    try {
      const prep = prepareParallax(layer.bitmap, depth, 480);
      const N = 36;
      const frames: ImageData[] = [];
      for (let i = 0; i < N; i++) {
        if (ctl.signal.aborted) throw new DOMException('cancelado', 'AbortError');
        const f = new ImageData(prep.W, prep.H);
        parallaxFrame(prep.img, prep.depth, f, parallaxOffset(px, i / N, Math.max(prep.W, prep.H)), px.pivot);
        frames.push(f);
        if (i % 4 === 0) {
          setBusy({ text: 'Generando fotogramas…', progress: (i / N) * 0.5 });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      setBusy({ text: 'Codificando GIF…', progress: 0.5 });
      await new Promise((r) => setTimeout(r, 0));
      const blob = encodeGif(frames, { delayMs: 66 });
      saveBlob(blob, `${useEditor.getState().fileName || 'imagen'}-3d.gif`);
      toast(`GIF listo (${Math.round(blob.size / 1024)} KB)`, 'success');
    } catch (e) {
      if (!isCancel(e)) toast(`No se pudo crear el GIF: ${e instanceof Error ? e.message : e}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportVideo = async () => {
    if (!layer || !depth) return;
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setBusy({ text: 'Grabando vídeo (tarda lo mismo que dura)…', progress: 0 });
    try {
      const prep = prepareParallax(layer.bitmap, depth, 720);
      const W = prep.W - (prep.W % 2), H = prep.H - (prep.H % 2);
      const N = 60;
      const out = new ImageData(prep.W, prep.H);
      const blob = await recordVideo({
        width: W,
        height: H,
        fps: 30,
        frames: N,
        loops: 2,
        signal: ctl.signal,
        onProgress: (f) => setBusy((b) => (b ? { ...b, progress: f } : b)),
        draw: (ctx, i) => {
          parallaxFrame(prep.img, prep.depth, out, parallaxOffset(px, i / N, Math.max(prep.W, prep.H)), px.pivot);
          ctx.putImageData(out, 0, 0);
        },
      });
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      saveBlob(blob, `${useEditor.getState().fileName || 'imagen'}-3d.${ext}`);
      toast(`Vídeo listo (${Math.round(blob.size / 1024)} KB)`, 'success');
    } catch (e) {
      if (!isCancel(e)) toast(`No se pudo grabar el vídeo: ${e instanceof Error ? e.message : e}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const videoOk = typeof window !== 'undefined' && !!pickVideoMime();
  const ready = phase.kind === 'ready';
  const set = (patch: Partial<BokehParams>) => setParams((p) => ({ ...p, ...patch }));

  const footer = (
    <>
      {busy && (
        <button type="button" className="btn" onClick={() => ctlRef.current?.abort()}>Cancelar proceso</button>
      )}
      <span style={{ flex: 1 }} />
      <button type="button" className="btn" onClick={close}>Cerrar</button>
      {mode === 'bokeh' ? (
        <button type="button" className="btn btn-primary" disabled={!ready || !!busy} onClick={() => void applyPortrait()} data-testid="apr-apply">
          <Icon name="check" size={15} /> Aplicar como capa nueva
        </button>
      ) : (
        <>
          <button type="button" className="btn" disabled={!ready || !!busy} onClick={() => void exportGif()} data-testid="apr-gif">
            <Icon name="download" size={15} /> GIF
          </button>
          <button type="button" className="btn btn-primary" disabled={!ready || !!busy || !videoOk} onClick={() => void exportVideo()}
            title={videoOk ? undefined : 'Tu navegador no puede grabar vídeo'}>
            <Icon name="download" size={15} /> Vídeo WebM
          </button>
        </>
      )}
    </>
  );

  return (
    <Dialog open={open} onClose={close} wide title={mode === 'bokeh' ? 'Modo retrato (bokeh)' : 'Efecto 3D (parallax)'} footer={footer}>
      <div className="apr">
        <div className="apr-stage">
          <div className="apr-canvas-wrap">
            <canvas ref={canvasRef} width={480} height={320} onPointerDown={onCanvasClick} aria-label={mode === 'bokeh' ? 'Vista previa: haz clic para elegir el punto de enfoque' : 'Vista previa del efecto 3D: clic para fijar el plano quieto'} />
            {ready && mode === 'bokeh' && !showDepth && (
              <span className="apr-focus" style={{ left: `${params.focusX * 100}%`, top: `${params.focusY * 100}%` }} aria-hidden="true" />
            )}
          </div>
          {ready && previewing && <span className="apr-badge">Actualizando…</span>}
          {phase.kind === 'depth' && (
            <div className="apr-overlay"><div><span className="spinner" aria-hidden="true" /><span>{phase.text}</span><small className="muted">Todo se calcula en tu dispositivo.</small></div></div>
          )}
          {phase.kind === 'error' && (
            <div className="apr-overlay" role="alert"><div><strong>No se pudo calcular la profundidad</strong><small>{phase.text}</small></div></div>
          )}
          {busy && (
            <div className="apr-overlay" role="status">
              <div style={{ width: '70%' }}>
                <span>{busy.text}</span>
                <div className="apr-progress" style={{ width: '100%' }}><span style={{ width: `${(busy.progress ?? 0) * 100}%` }} /></div>
              </div>
            </div>
          )}
        </div>

        <div className="apr-side">
          <Segmented<PortraitMode> label="Efecto" value={mode} onChange={setMode}
            options={[{ value: 'bokeh', label: 'Retrato' }, { value: 'parallax', label: 'Efecto 3D' }]} />
          {mode === 'bokeh' ? (
            <>
              <p className="apr-tip"><strong>Haz clic</strong> en la vista previa sobre lo que quieras nítido (por ejemplo, los ojos). Lo que esté más lejos o más cerca se desenfoca.</p>
              <Slider label="Intensidad" value={params.intensity} min={0} max={100} defaultValue={DEFAULT_BOKEH.intensity}
                onChange={(v) => set({ intensity: v })} onReset={() => set({ intensity: DEFAULT_BOKEH.intensity })}
                help="Tamaño máximo del desenfoque (como abrir más el diafragma)." />
              <Slider label="Zona nítida" value={params.dof} min={0} max={100} defaultValue={DEFAULT_BOKEH.dof}
                onChange={(v) => set({ dof: v })} onReset={() => set({ dof: DEFAULT_BOKEH.dof })}
                help="Profundidad de campo: cuánto espacio delante y detrás del foco queda nítido." />
              <Slider label="Brillo de las luces" value={params.highlights} min={0} max={100} defaultValue={DEFAULT_BOKEH.highlights}
                onChange={(v) => set({ highlights: v })} onReset={() => set({ highlights: DEFAULT_BOKEH.highlights })}
                help="Realza los puntos de luz desenfocados para que se vean como círculos brillantes." />
              <h3>Forma del bokeh</h3>
              <div className="apr-chips" role="radiogroup" aria-label="Forma del bokeh">
                {([['circulo', 'Círculo'], ['hexagono', 'Hexágono'], ['estrella', 'Estrella'], ['corazon', 'Corazón']] as [BokehShape, string][]).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={params.shape === v} className={`chip ${params.shape === v ? 'is-on' : ''}`} onClick={() => set({ shape: v })}>{l}</button>
                ))}
              </div>
              <label className="apr-toggle"><input type="checkbox" checked={params.foreground} onChange={(e) => set({ foreground: e.target.checked })} /> Desenfocar también el primer plano</label>
              <label className="apr-toggle"><input type="checkbox" checked={showDepth} onChange={(e) => setShowDepth(e.target.checked)} /> Ver mapa de profundidad</label>
            </>
          ) : (
            <>
              <p className="apr-tip">La foto se anima con un leve movimiento de cámara: lo cercano se desplaza más que el fondo. <strong>Clic</strong> en la vista previa para elegir qué plano queda quieto.</p>
              <Slider label="Movimiento" value={px.amount} min={5} max={100} defaultValue={DEFAULT_PARALLAX.amount}
                onChange={(v) => setPx((p) => ({ ...p, amount: v }))} onReset={() => setPx((p) => ({ ...p, amount: DEFAULT_PARALLAX.amount }))} />
              <h3>Trayectoria</h3>
              <div className="apr-chips" role="radiogroup" aria-label="Trayectoria">
                {([['circulo', 'Circular'], ['horizontal', 'Horizontal'], ['vertical', 'Vertical'], ['zoom', 'Acercamiento']] as [ParallaxMotion, string][]).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={px.motion === v} className={`chip ${px.motion === v ? 'is-on' : ''}`} onClick={() => setPx((p) => ({ ...p, motion: v }))}>{l}</button>
                ))}
              </div>
              <p className="apr-tip">Exporta un GIF (480 px, 2,4 s en bucle) o un vídeo WebM (720 px, 4 s). El vídeo se graba en tiempo real.</p>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function openAiTab() {
  const ui = useUI.getState();
  ui.setRightTab('ai');
  ui.setSheetOpen(true);
}

export default {
  overlays: [PortraitDialog],
  menus: [
    {
      id: 'ia',
      label: 'IA',
      icon: 'sparkles',
      items: () => {
        const hasImage = !!activeImageLayer();
        return [
          { label: 'Centro de módulos', icon: 'download', onSelect: () => useUI.getState().openDialog('ai') },
          { label: 'Herramientas IA (panel)', icon: 'sparkles', onSelect: openAiTab },
          { label: 'Modo retrato (bokeh)…', icon: 'image', disabled: !hasImage, onSelect: () => openPortrait('bokeh') },
          { label: 'Efecto 3D (parallax)…', icon: 'image', disabled: !hasImage, onSelect: () => openPortrait('parallax') },
          { label: 'Revisar contenido sensible', icon: 'eye', disabled: !hasImage, onSelect: () => { openAiTab(); runAiAction('nsfw'); } },
          { label: 'Introducción a la IA local', icon: 'info', onSelect: () => openOnboarding() },
        ];
      },
    },
  ],
} satisfies UiExtension;
