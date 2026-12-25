import { TAU, type Pt } from './util';

/** What a skin is, and the path builders the skins share. Front up, eyes 3 units ahead of the centre, the whole sticker inside VIRUS_SIZE. */

export type Shape = Path2D[];
export interface Design {
  /** Silhouette parts (filled one by one, so overlaps never cancel). */
  shape(): Shape;
  /** Paints the face inside the silhouette (already clipped): main colour first, then the second tone. */
  face(c: CanvasRenderingContext2D, main: string, dark: string, light: string): void;
  /** Size of the eyes on a shape with little room for a face, 1 = as everywhere. */
  eye?: number;
}

// ------------------------------------------------------------------ path builders
export const circle = (p: Path2D, x: number, y: number, r: number) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); };
export const rot = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** Polygon given in a frame where +x points outwards along angle a. */
export function radial(a: number, pts: Pt[]) {
  const p = new Path2D();
  pts.map((q) => rot(q, a)).forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
export const disc = (r: number, x = 0, y = 0) => { const p = new Path2D(); circle(p, x, y, r); return p; };
export const fillAll = (c: CanvasRenderingContext2D, s: Shape) => s.forEach((p) => c.fill(p));
