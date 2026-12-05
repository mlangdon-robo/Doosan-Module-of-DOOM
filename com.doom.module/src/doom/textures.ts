export interface Sample {
  r: number;
  g: number;
  b: number;
  a: number;
}

export class Pix {
  readonly rgba: Uint8ClampedArray;

  constructor(readonly w: number, readonly h: number, rgba?: Uint8ClampedArray) {
    this.rgba = rgba ?? new Uint8ClampedArray(w * h * 4);
  }

  set(x: number, y: number, r: number, g: number, b: number, a = 255): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.rgba[i] = r;
    this.rgba[i + 1] = g;
    this.rgba[i + 2] = b;
    this.rgba[i + 3] = a;
  }

  sample(u: number, v: number, out: Sample, wrapV: boolean): void {
    let x = Math.floor(u) % this.w;
    if (x < 0) x += this.w;
    let y = Math.floor(v);
    if (wrapV) {
      y %= this.h;
      if (y < 0) y += this.h;
    } else if (y < 0) y = 0;
    else if (y >= this.h) y = this.h - 1;
    const i = (y * this.w + x) * 4;
    out.r = this.rgba[i];
    out.g = this.rgba[i + 1];
    out.b = this.rgba[i + 2];
    out.a = this.rgba[i + 3];
  }
}

export function solidPix(w: number, h: number, r: number, g: number, b: number): Pix {
  const pix = new Pix(w, h);
  for (let i = 0; i < w * h; i++) {
    pix.rgba[i * 4] = r;
    pix.rgba[i * 4 + 1] = g;
    pix.rgba[i * 4 + 2] = b;
    pix.rgba[i * 4 + 3] = 255;
  }
  return pix;
}

function hash(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (n ^ (n >> 13)) >>> 0;
  return (n % 1000) / 1000;
}

function brick(): Pix {
  const pix = new Pix(64, 128);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const row = Math.floor(y / 10);
      const shift = row % 2 ? 16 : 0;
      const mortar = y % 10 === 0 || (x + shift) % 32 === 0;
      const n = hash(x, y);
      const shade = mortar ? 48 + n * 10 : 132 + n * 50;
      pix.set(x, y, shade, shade * 0.42, shade * 0.28);
    }
  }
  return pix;
}

function startan(): Pix {
  const pix = new Pix(64, 128);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const panel = Math.floor(x / 16);
      const edge = x % 16 === 0 || y % 32 === 0;
      const n = hash(x, y);
      const base = 150 + panel * 8 + n * 24;
      pix.set(x, y, edge ? 70 : base, edge ? 64 : base * 0.86, edge ? 48 : base * 0.62);
    }
  }
  return pix;
}

function door(): Pix {
  const pix = new Pix(96, 128);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const frame = x < 5 || x > 90 || y < 5 || y > 122;
      const bar = y > 62 && y < 74 && x > 16 && x < 80;
      const n = hash(x, y);
      if (frame || bar) pix.set(x, y, 42, 26, 20);
      else pix.set(x, y, 118 + n * 28, 74 + n * 14, 46);
    }
  }
  return pix;
}

function jamb(): Pix {
  const pix = new Pix(16, 128);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const stripe = x < 2 || x > 13;
      pix.set(x, y, stripe ? 40 : 90, stripe ? 40 : 90, stripe ? 42 : 96);
    }
  }
  return pix;
}

function exitSign(): Pix {
  const pix = new Pix(32, 128);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const band = Math.floor(y / 8) % 2 === 0;
      pix.set(x, y, band ? 190 : 40, band ? 40 : 36, band ? 32 : 34);
    }
  }
  return pix;
}

function step(): Pix {
  const pix = new Pix(64, 32);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const edge = y < 2;
      pix.set(x, y, edge ? 40 : 110, edge ? 40 : 108, edge ? 36 : 100);
    }
  }
  return pix;
}

function tiles(r: number, g: number, b: number, gap: number): Pix {
  const pix = new Pix(64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const grout = x % gap === 0 || y % gap === 0;
      const n = hash(x, y);
      pix.set(
        x,
        y,
        grout ? 30 : r + n * 18,
        grout ? 30 : g + n * 16,
        grout ? 28 : b + n * 12
      );
    }
  }
  return pix;
}

function sky(): Pix {
  const pix = new Pix(256, 128);
  for (let y = 0; y < pix.h; y++) {
    for (let x = 0; x < pix.w; x++) {
      const t = y / pix.h;
      const n = hash(x, y);
      const star = n > 0.985 && y < 70;
      if (star) pix.set(x, y, 230, 220, 180);
      else pix.set(x, y, 18 + t * 40, 24 + t * 20, 48 + (1 - t) * 40);
    }
  }
  return pix;
}

export class ArtStore {
  readonly walls = new Map<string, Pix>();
  readonly flats = new Map<string, Pix>();
  readonly sprites = new Map<string, Pix>();
  sky: Pix;
  private fallback: Pix;

  constructor() {
    this.sky = sky();
    this.fallback = solidPix(16, 16, 180, 0, 180);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0) this.fallback.set(x, y, 20, 20, 20);
      }
    }
  }

  getWall(name: string): Pix {
    const key = name.replace(/\0/g, "").trim().toUpperCase();
    if (!key || key === "-") return this.fallback;
    return this.walls.get(key) ?? this.fallback;
  }

  getFlat(name: string): Pix {
    const key = name.replace(/\0/g, "").trim().toUpperCase();
    if (!key || key === "-" || key === "F_SKY1") return this.sky;
    return this.flats.get(key) ?? this.fallback;
  }

  getSprite(name: string): Pix | null {
    const key = name.replace(/\0/g, "").trim().toUpperCase();
    return this.sprites.get(key) ?? null;
  }

  pickSprite(base: string, frame: string): Pix | null {
    const names = [
      base + frame + "0",
      base + frame + "1",
      base + frame + "2A8",
      base + "A0",
      base + "A1",
    ];
    for (const name of names) {
      const pix = this.getSprite(name);
      if (pix) return pix;
    }
    return null;
  }
}

export function builtinArt(): ArtStore {
  const art = new ArtStore();
  art.walls.set("BRICK", brick());
  art.walls.set("STARTAN", startan());
  art.walls.set("DOOR", door());
  art.walls.set("JAMB", jamb());
  art.walls.set("EXIT", exitSign());
  art.walls.set("STEP", step());
  art.flats.set("FLOOR", tiles(92, 90, 86, 16));
  art.flats.set("PFLOOR", tiles(128, 110, 78, 16));
  art.flats.set("CEIL", tiles(70, 62, 54, 32));
  return art;
}

export function checker(name: string): Pix {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 33 + name.charCodeAt(i)) >>> 0;
  return solidPix(8, 8, h & 255, (h >> 8) & 255, (h >> 16) & 255);
}
