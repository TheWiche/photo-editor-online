import type { SVGProps } from 'react';

/** Iconos lineales 24x24 dibujados a mano (stroke = currentColor). */
const P: Record<string, string> = {
  move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
  crop: 'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2',
  rotate: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  rotateCw: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  text: 'M4 7V4h16v3M9 20h6M12 4v16',
  brush: 'M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z',
  eraser: 'M7 21l-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L13 19M22 21H7M5 11l9 9',
  eyedropper: 'M2 22l1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4z',
  hand: 'M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  zoomIn: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM21 21l-4.35-4.35M11 8v6M8 11h6',
  zoomOut: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM21 21l-4.35-4.35M8 11h6',
  fit: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M9.9 4.2A9.1 9.1 0 0 1 12 4c6.5 0 10 8 10 8a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6A17.2 17.2 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.9-1',
  copy: 'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  help: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  sparkles: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9zM5 2l.6 1.4L7 4l-1.4.6L5 6l-.6-1.4L3 4l1.4-.6z',
  layers: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  wand: 'M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M15 9h.01M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5',
  x: 'M18 6L6 18M6 6l12 12',
  chevronUp: 'M18 15l-6-6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  image: 'M3 3h18v18H3zM8.5 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM21 15l-5-5L5 21',
  flipH: 'M12 3v18M16 7l4 5-4 5zM8 7l-4 5 4 5z',
  flipV: 'M3 12h18M7 8l5-4 5 4zM7 16l5 4 5-4z',
  check: 'M20 6L9 17l-5-5',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 16v-4M12 8h.01',
  menu: 'M3 6h18M3 12h18M3 18h18',
  duplicate: 'M8 8h12v12H8zM4 16V4h12',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  compare: 'M12 3v18M5 5h4v14H5zM15 5h4v14h-4z',
  keyboard: 'M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10',
  reset: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
  alignLeft: 'M3 6h18M3 12h12M3 18h16',
  alignCenter: 'M3 6h18M6 12h12M4 18h16',
  alignRight: 'M3 6h18M9 12h12M5 18h16',
  grip: 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01',
  drop: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0z',
  selRect: 'M4 4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4M4 7V4',
  selEllipse: 'M12 4c-1.5 0-3 .3-4.2.9M16.2 4.9A8 8 0 0 1 20 10M20 14a8 8 0 0 1-3.8 5.1M12 20c-1.5 0-3-.3-4.2-.9M3.8 14A8 8 0 0 1 4 10M7.8 4.9',
  lasso: 'M7 22a5 5 0 0 1-2-4M3.3 14.6C2.5 13.5 2 12.3 2 11c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8c-1.1 0-2.2-.1-3.2-.4M5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  polyLasso: 'M3 15L6 4l9 2 6 7-7 6-5-1M7 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M9 20l-2 2',
  quickSelect: 'M14 4a4 4 0 0 1 4 4M18 3l2-1M21 6l1-2M9.5 9.5L3 20l3 1 7-8M12 8a4 4 0 0 1 4 4c0 1-.4 2-1 2.6',
  stamp: 'M9 3h6v4l-1 2v3h5a2 2 0 0 1 2 2v2H3v-2a2 2 0 0 1 2-2h5V9L9 7zM4 20h16',
  heal: 'M10.5 3.5l10 10a3.5 3.5 0 0 1 0 5l-2 2a3.5 3.5 0 0 1-5 0l-10-10a3.5 3.5 0 0 1 0-5l2-2a3.5 3.5 0 0 1 5 0zM12 12h.01M10 10h.01M14 14h.01M10 14h.01M14 10h.01',
  blurZone: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0zM8 14h.01M12 12h.01M16 14h.01M12 17h.01M10 9h.01',
  liquify: 'M3 8c3-3 6 3 9 0s6-3 9 0M3 14c3-3 6 3 9 0s6-3 9 0M3 20c3-3 6 3 9 0s6-3 9 0',
  straighten: 'M2 16l20-8M2 12h20M5 9v6M19 9v6',
  perspective: 'M5 4l14 2v12l-14 2zM5 12h14M12 5v14',
  curves: 'M3 21L21 3M3 21c4-1 6-5 9-9s5-8 9-9M3 3v18h18',
};

export type IconName = keyof typeof P;

export const isIconName = (n: string): n is IconName => Object.prototype.hasOwnProperty.call(P, n);

/** Icono por nombre o por datos de trazado SVG (`path`, caja 24×24). */
export function Icon({ name, path, size = 18, ...rest }: { name?: IconName; path?: string; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={path ?? (name ? P[name] : '')} />
    </svg>
  );
}
