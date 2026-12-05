import { Line } from "./types";

export function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

export function normAngle(angle: number): number {
  const turn = Math.PI * 2;
  let a = angle % turn;
  if (a < 0) a += turn;
  return a;
}

export function raySegment(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  line: Line
): { t: number; u: number } | null {
  const sx = line.x2 - line.x1;
  const sy = line.y2 - line.y1;
  const den = dx * sy - dy * sx;
  if (Math.abs(den) < 1e-8) return null;
  const t = ((line.x1 - ox) * sy - (line.y1 - oy) * sx) / den;
  const u = ((line.x1 - ox) * dy - (line.y1 - oy) * dx) / den;
  if (t < 0 || u < -1e-4 || u > 1 + 1e-4) return null;
  return { t, u: clamp(u, 0, 1) };
}

export function distToSegment(px: number, py: number, line: Line): number {
  const vx = line.x2 - line.x1;
  const vy = line.y2 - line.y1;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - line.x1) * vx + (py - line.y1) * vy) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const x = line.x1 + t * vx;
  const y = line.y1 + t * vy;
  return Math.hypot(px - x, py - y);
}

function sideOf(x1: number, y1: number, x2: number, y2: number, px: number, py: number): number {
  return (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
}

export function segmentsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  line: Line
): boolean {
  const d1 = sideOf(line.x1, line.y1, line.x2, line.y2, ax, ay);
  const d2 = sideOf(line.x1, line.y1, line.x2, line.y2, bx, by);
  const d3 = sideOf(ax, ay, bx, by, line.x1, line.y1);
  const d4 = sideOf(ax, ay, bx, by, line.x2, line.y2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function rayCircle(
  px: number,
  py: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  radius: number
): number | null {
  const ox = cx - px;
  const oy = cy - py;
  const proj = ox * dx + oy * dy;
  if (proj < 0) return null;
  const missX = cx - (px + dx * proj);
  const missY = cy - (py + dy * proj);
  if (missX * missX + missY * missY > radius * radius) return null;
  return proj;
}
