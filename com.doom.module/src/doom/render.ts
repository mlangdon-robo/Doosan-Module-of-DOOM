import { clamp } from "./geom";
import { Sample } from "./textures";
import { Camera, ML_DONTPEGBOTTOM, ML_DONTPEGTOP, Sector } from "./types";
import { World } from "./world";

let depth = new Float32Array(0);
const color: Sample = { r: 0, g: 0, b: 0, a: 255 };

function dimFor(light: number, dist: number): number {
  const base = 0.22 + (0.78 * clamp(light, 0, 255)) / 255;
  const fall = 0.5 + 0.5 * Math.min(1, 260 / (dist + 1));
  return base * fall;
}

function write(
  buf: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  dim: number,
  z: number
): void {
  const i = y * width + x;
  if (z >= depth[i]) return;
  depth[i] = z;
  const o = i * 4;
  buf[o] = color.r * dim;
  buf[o + 1] = color.g * dim;
  buf[o + 2] = color.b * dim;
  buf[o + 3] = 255;
}

export function renderFrame(
  world: World,
  cam: Camera,
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  automap: boolean
): void {
  const pixels = width * height;
  if (depth.length < pixels) depth = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    depth[i] = 1e9;
    const o = i * 4;
    buf[o] = 12;
    buf[o + 1] = 10;
    buf[o + 2] = 14;
    buf[o + 3] = 255;
  }
  const sectorOk = cam.sector >= 0 && !!world.sectors[cam.sector];
  if (sectorOk) drawView(world, cam, buf, width, height);
  drawSprites(world, cam, buf, width, height);
  if (automap) drawAutomap(world, cam, buf, width, height);
}

function drawView(
  world: World,
  cam: Camera,
  buf: Uint8ClampedArray,
  width: number,
  height: number
): void {
  const dirX = Math.cos(cam.angle);
  const dirY = Math.sin(cam.angle);
  const planeX = Math.sin(cam.angle);
  const planeY = -Math.cos(cam.angle);
  const focal = width / 2;
  const horizon = height / 2;

  for (let x = 0; x < width; x++) {
    const camX = width === 1 ? 0 : (2 * x) / (width - 1) - 1;
    let rdx = dirX + planeX * camX;
    let rdy = dirY + planeY * camX;
    const len = Math.hypot(rdx, rdy) || 1;
    rdx /= len;
    rdy /= len;
    const cosDelta = rdx * dirX + rdy * dirY || 0.0001;
    let sector = cam.sector;
    let minT = 1e-4;
    let clipTop = 0;
    let clipBot = height - 1;

    const project = (z: number, perp: number) => horizon - ((z - cam.eyeZ) * focal) / perp;
    const worldZ = (y: number, perp: number) => cam.eyeZ + ((horizon - y) * perp) / focal;

    for (let guard = 0; guard < 48 && clipTop <= clipBot; guard++) {
      const front = world.sectors[sector];
      if (!front) break;
      const hit = world.hit(sector, cam.x, cam.y, rdx, rdy, minT);
      if (!hit) {
        paintPlane(world, buf, width, height, x, front, "ceil", clipTop, Math.min(horizon, clipBot), cam, rdx, rdy, focal, horizon, cosDelta);
        paintPlane(world, buf, width, height, x, front, "floor", Math.max(horizon, clipTop), clipBot, cam, rdx, rdy, focal, horizon, cosDelta);
        break;
      }
      const perp = Math.max(0.5, hit.t * cosDelta);
      const yCeil = project(front.ceil, perp);
      const yFloor = project(front.floor, perp);
      paintPlane(world, buf, width, height, x, front, "ceil", clipTop, Math.min(yCeil, clipBot), cam, rdx, rdy, focal, horizon, cosDelta);
      paintPlane(world, buf, width, height, x, front, "floor", Math.max(yFloor, clipTop), clipBot, cam, rdx, rdy, focal, horizon, cosDelta);

      const otherIndex = hit.line.frontSector === sector ? hit.line.backSector : hit.line.frontSector;
      const sideIndex = hit.line.frontSector === sector ? hit.line.front : hit.line.back;
      const side = sideIndex >= 0 ? world.sides[sideIndex] : undefined;
      const other = otherIndex >= 0 ? world.sectors[otherIndex] : undefined;
      const closed =
        !other ||
        other.ceil - other.floor < 4 ||
        other.floor >= front.ceil - 1 ||
        other.ceil <= front.floor + 1;

      const paintWall = (y0: number, y1: number, kind: "mid" | "upper" | "lower", masked: boolean) => {
        if (!side) return;
        const name = kind === "mid" ? side.mid : kind === "upper" ? side.top : side.bot;
        if (!name || name === "-") return;
        const tex = world.art.getWall(name);
        const texU = hit.u * hit.line.length + side.xOff;
        const a = Math.max(0, clipTop, Math.ceil(Math.min(y0, y1)));
        const b = Math.min(height - 1, clipBot, Math.floor(Math.max(y0, y1)));
        for (let y = a; y <= b; y++) {
          const row = rowAt(kind, hit.line.flags, tex.h, front, other, side.yOff, worldZ(y, perp));
          tex.sample(texU, row, color, false);
          if (color.a < 128) {
            if (masked) continue;
            color.r = 0;
            color.g = 0;
            color.b = 0;
            color.a = 255;
          }
          write(buf, width, x, y, dimFor(front.light, perp), perp);
        }
      };

      if (closed) {
        paintWall(yCeil, yFloor, side && side.mid && side.mid !== "-" ? "mid" : "upper", false);
        break;
      }
      const skyBoth = front.ceilTex === "F_SKY1" && other!.ceilTex === "F_SKY1";
      if (!skyBoth && other!.ceil < front.ceil) paintWall(yCeil, project(other!.ceil, perp), "upper", false);
      if (other!.floor > front.floor) paintWall(project(other!.floor, perp), yFloor, "lower", false);
      if (side && side.mid && side.mid !== "-") paintWall(project(other!.ceil, perp), project(other!.floor, perp), "mid", true);
      clipTop = Math.max(clipTop, Math.floor(project(Math.min(front.ceil, other!.ceil), perp)));
      clipBot = Math.min(clipBot, Math.ceil(project(Math.max(front.floor, other!.floor), perp)));
      sector = otherIndex;
      minT = hit.t + 1e-4;
    }
  }
}

function rowAt(
  kind: "mid" | "upper" | "lower",
  flags: number,
  texH: number,
  front: Sector,
  back: Sector | undefined,
  yOff: number,
  z: number
): number {
  let row0 = front.ceil;
  if (kind === "mid") row0 = flags & ML_DONTPEGBOTTOM ? front.floor + texH : front.ceil;
  else if (kind === "upper") row0 = flags & ML_DONTPEGTOP ? front.ceil : (back ? back.ceil : front.floor) + texH;
  else row0 = flags & ML_DONTPEGBOTTOM ? front.ceil : back ? back.floor : front.floor;
  return row0 + yOff - z;
}

function paintPlane(
  world: World,
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  sector: Sector,
  kind: "floor" | "ceil",
  y0: number,
  y1: number,
  cam: Camera,
  rdx: number,
  rdy: number,
  focal: number,
  horizon: number,
  cosDelta: number
): void {
  const a = Math.max(0, Math.ceil(Math.min(y0, y1)));
  const b = Math.min(height - 1, Math.floor(Math.max(y0, y1)));
  const texName = kind === "floor" ? sector.floorTex : sector.ceilTex;
  const skyFlat = kind === "ceil" && texName === "F_SKY1";
  const flat = world.art.getFlat(texName);
  const planeZ = kind === "floor" ? sector.floor : sector.ceil;
  for (let y = a; y <= b; y++) {
    let straight = 1e8;
    if (!skyFlat) {
      const denom = kind === "floor" ? y - horizon : horizon - y;
      const deltaH = kind === "floor" ? cam.eyeZ - planeZ : planeZ - cam.eyeZ;
      if (Math.abs(denom) < 0.5) continue;
      straight = (deltaH * focal) / denom;
      if (!(straight > 0)) continue;
    }
    if (skyFlat) world.art.sky.sample(cam.angle * 40 + x, (y / height) * world.art.sky.h, color, true);
    else flat.sample(cam.x + rdx * (straight / cosDelta), cam.y + rdy * (straight / cosDelta), color, true);
    write(buf, width, x, y, dimFor(sector.light, skyFlat ? 220 : straight), skyFlat ? 1e8 : straight);
  }
}

function drawSprites(
  world: World,
  cam: Camera,
  buf: Uint8ClampedArray,
  width: number,
  height: number
): void {
  const dirX = Math.cos(cam.angle);
  const dirY = Math.sin(cam.angle);
  const rightX = Math.sin(cam.angle);
  const rightY = -Math.cos(cam.angle);
  const focal = width / 2;
  const horizon = height / 2;
  const list = world.things.filter((thing) => {
    if (thing.kind === "item" && thing.dead) return false;
    if (thing.kind === "barrel" && thing.dead) return false;
    return true;
  });
  list.sort((a, b) => {
    const da = (a.x - cam.x) ** 2 + (a.y - cam.y) ** 2;
    const db = (b.x - cam.x) ** 2 + (b.y - cam.y) ** 2;
    return db - da;
  });
  for (const actor of list) {
    const dx = actor.x - cam.x;
    const dy = actor.y - cam.y;
    const fwd = dx * dirX + dy * dirY;
    if (fwd < 18) continue;
    const right = dx * rightX + dy * rightY;
    const screenX = (width - 1) / 2 + (right / fwd) * focal;
    const frame = Math.floor(world.time * 4) % 2 === 0 ? "A" : "B";
    const pix = world.art.pickSprite(actor.sprite, actor.dead ? "A" : frame);
    const worldH = actor.height * (actor.dead ? 0.28 : 1);
    const screenH = Math.max(2, Math.min(height * 0.72, (worldH * focal) / fwd));
    const aspect = pix ? pix.w / pix.h : (actor.radius * 2) / Math.max(1, actor.height);
    const screenW = Math.max(2, screenH * aspect);
    const headY = horizon - ((actor.z + worldH - cam.eyeZ) * focal) / fwd;
    const x0 = Math.floor(screenX - screenW / 2);
    const x1 = Math.ceil(screenX + screenW / 2);
    const dim = (actor.dead ? 0.45 : 1) * dimFor(180, fwd);
    for (let sx = x0; sx <= x1; sx++) {
      if (sx < 0 || sx >= width) continue;
      const u = ((sx - (screenX - screenW / 2)) / screenW) * (pix ? pix.w : 1);
      for (let sy = Math.floor(headY); sy <= Math.ceil(headY + screenH); sy++) {
        if (sy < 0 || sy >= height) continue;
        if (pix) {
          pix.sample(u, ((sy - headY) / screenH) * pix.h, color, false);
          if (color.a < 128) continue;
        } else {
          const shade = 1 - ((sy - headY) / screenH) * 0.35;
          color.r = actor.color[0] * shade;
          color.g = actor.color[1] * shade;
          color.b = actor.color[2] * shade;
          color.a = 255;
        }
        write(buf, width, sx, sy, dim, fwd);
      }
    }
  }
}

function drawAutomap(
  world: World,
  cam: Camera,
  buf: Uint8ClampedArray,
  width: number,
  height: number
): void {
  const mw = Math.max(80, Math.floor(width * 0.34));
  const mh = Math.max(60, Math.floor(height * 0.34));
  const ox = 8;
  const oy = 8;
  for (let y = oy; y < oy + mh && y < height; y++) {
    for (let x = ox; x < ox + mw && x < width; x++) {
      const o = (y * width + x) * 4;
      buf[o] = 8;
      buf[o + 1] = 10;
      buf[o + 2] = 12;
      buf[o + 3] = 255;
    }
  }
  const scale = mw / 1400;
  const cx = ox + mw / 2;
  const cy = oy + mh / 2;
  const px = (x: number) => cx + (x - cam.x) * scale;
  const py = (y: number) => cy - (y - cam.y) * scale;
  for (const line of world.lines) {
    const x1 = px(line.x1);
    const y1 = py(line.y1);
    const x2 = px(line.x2);
    const y2 = py(line.y2);
    const outside = (x: number, y: number) => x < ox - 8 || y < oy - 8 || x > ox + mw + 8 || y > oy + mh + 8;
    if (outside(x1, y1) && outside(x2, y2)) continue;
    const red = line.special ? 220 : 150;
    stroke(buf, width, height, x1, y1, x2, y2, red, line.special ? 180 : 170, 120, ox, oy, mw, mh);
  }
  for (const thing of world.things) {
    if (thing.dead) continue;
    const x = px(thing.x);
    const y = py(thing.y);
    const rgb = thing.kind === "item" ? [80, 200, 90] : thing.kind === "barrel" ? [200, 140, 40] : [220, 60, 50];
    dot(buf, width, height, x, y, rgb[0], rgb[1], rgb[2], ox, oy, mw, mh);
  }
  const fx = px(cam.x + Math.cos(cam.angle) * 40);
  const fy = py(cam.y + Math.sin(cam.angle) * 40);
  stroke(buf, width, height, px(cam.x), py(cam.y), fx, fy, 240, 190, 60, ox, oy, mw, mh);
}

function dot(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  ox: number,
  oy: number,
  mw: number,
  mh: number
): void {
  for (let yy = -1; yy <= 1; yy++) {
    for (let xx = -1; xx <= 1; xx++) {
      const px = (x + xx) | 0;
      const py = (y + yy) | 0;
      if (px < ox || py < oy || px >= ox + mw || py >= oy + mh || px >= width || py >= height) continue;
      const o = (py * width + px) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = 255;
    }
  }
}

function stroke(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
  ox: number,
  oy: number,
  mw: number,
  mh: number
): void {
  let ix = x0 | 0;
  let iy = y0 | 0;
  const tx = x1 | 0;
  const ty = y1 | 0;
  const dx = Math.abs(tx - ix);
  const sx = ix < tx ? 1 : -1;
  const dy = -Math.abs(ty - iy);
  const sy = iy < ty ? 1 : -1;
  let err = dx + dy;
  for (let n = 0; n < 400; n++) {
    if (ix >= ox && iy >= oy && ix < ox + mw && iy < oy + mh && ix >= 0 && iy >= 0 && ix < width && iy < height) {
      const o = (iy * width + ix) * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = 255;
    }
    if (ix === tx && iy === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      ix += sx;
    }
    if (e2 <= dx) {
      err += dx;
      iy += sy;
    }
  }
}
