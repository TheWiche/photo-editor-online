/** Estado de UI de las funciones de producto (diálogos abiertos, proyecto actual, recuperación). */
import { create } from 'zustand';

export interface RecoverInfo { name: string; savedAt: number; width: number; height: number }

interface ProductState {
  projectsOpen: boolean;
  exportOpen: boolean;
  /** Formato sugerido al abrir la exportación avanzada (p. ej. «pdf» desde el menú). */
  exportPreset: string | null;
  compareOpen: boolean;
  /** Proyecto de IndexedDB asociado al documento actual. */
  currentId: string | null;
  recover: RecoverInfo | null;
  set(p: Partial<Omit<ProductState, 'set'>>): void;
}

export const useProduct = create<ProductState>()((set) => ({
  projectsOpen: false, exportOpen: false, exportPreset: null, compareOpen: false, currentId: null, recover: null,
  set: (p) => set(p),
}));

export const productUI = {
  openProjects: () => useProduct.getState().set({ projectsOpen: true }),
  openExport: (preset?: string) => useProduct.getState().set({ exportOpen: true, exportPreset: preset ?? null }),
  toggleCompare: (on?: boolean) => { const s = useProduct.getState(); s.set({ compareOpen: on ?? !s.compareOpen }); },
};
