/** Opciones de las herramientas de selección, retoque y geometría (no forman parte del historial). */
import { create } from 'zustand';
import type { Point } from './defaults';
import type { LiquifyMode } from './retouch';
import type { SelMode } from './selection';

export interface ToolSettings {
  selMode: SelMode;
  /** Plumado aplicado a cada forma nueva (px). */
  selFeather: number;
  tolerance: number;
  contiguous: boolean;
  /** Varita/selección rápida: muestrear todas las capas (lo que se ve) o sólo la activa. */
  sampleAll: boolean;
  /** Tampón/corrector: origen en px de documento (Alt+clic). */
  cloneSource: Point | null;
  cloneAligned: boolean;
  fxKind: 'blur' | 'pixelate';
  fxAmount: number;
  liqMode: LiquifyMode;
  liqPressure: number;
  straightenAngle: number;
  straightenCrop: boolean;
  perspQuad: Point[] | null;
  perspFit: boolean;
  perspPreview: boolean;
  set(patch: Partial<Omit<ToolSettings, 'set'>>): void;
}

export const useToolSettings = create<ToolSettings>()((set) => ({
  selMode: 'new',
  selFeather: 0,
  tolerance: 32,
  contiguous: true,
  sampleAll: true,
  cloneSource: null,
  cloneAligned: true,
  fxKind: 'blur',
  fxAmount: 30,
  liqMode: 'push',
  liqPressure: 50,
  straightenAngle: 0,
  straightenCrop: true,
  perspQuad: null,
  perspFit: true,
  perspPreview: false,
  set: (patch) => set(patch),
}));

export const toolSettings = () => useToolSettings.getState();
