/** Puente mínimo entre las herramientas de IA y el estado del editor (solo vía su API pública). */
import type { Layer } from '../../core/contracts';
import { useEditor } from '../../core/store';

export type ImageLayer = Layer & { bitmap: ImageBitmap };

export function activeImageLayer(): ImageLayer | null {
  const s = useEditor.getState();
  const l = s.doc?.layers.find((x) => x.id === s.doc?.activeLayerId);
  return l?.bitmap ? (l as ImageLayer) : null;
}

export function layerExists(id: string): boolean {
  return !!useEditor.getState().doc?.layers.some((l) => l.id === id);
}

/** Añade una capa resultado con la misma posición/escala/rotación que la capa origen (un paso de historial). */
export function addResultLayer(src: Layer, bitmap: ImageBitmap, name: string, label: string): string {
  const ow = src.bitmap?.width ?? bitmap.width, oh = src.bitmap?.height ?? bitmap.height;
  const sx = src.scaleX * (ow / bitmap.width), sy = src.scaleY * (oh / bitmap.height);
  const cx = src.x + ow / 2, cy = src.y + oh / 2;
  return useEditor.getState().addLayer(
    { name, kind: 'image', bitmap, x: cx - bitmap.width / 2, y: cy - bitmap.height / 2, scaleX: sx, scaleY: sy, rotation: src.rotation },
    { label },
  );
}
