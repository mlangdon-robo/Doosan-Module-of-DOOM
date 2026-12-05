import { ArtStore, Pix } from "./textures";
import { normName } from "./types";
import { Wad } from "./wad";

interface PatchRef {
  x: number;
  y: number;
  index: number;
}

interface TextureDef {
  w: number;
  h: number;
  patches: PatchRef[];
}

function readName(bytes: Uint8Array, offset: number): string {
  let end = offset;
  const stop = Math.min(offset + 8, bytes.length);
  while (end < stop && bytes[end] !== 0) end++;
  let text = "";
  for (let i = offset; i < end; i++) text += String.fromCharCode(bytes[i]);
  return normName(text);
}

function decodePatch(data: Uint8Array, palette: Uint8Array): Pix | null {
  if (data.length < 8) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const w = view.getInt16(0, true);
  const h = view.getInt16(2, true);
  if (w <= 0 || h <= 0 || w > 1024 || h > 2048) return null;
  if (8 + w * 4 > data.length) return null;
  const pix = new Pix(w, h);
  for (let x = 0; x < w; x++) {
    let cursor = view.getInt32(8 + x * 4, true);
    if (cursor < 0 || cursor >= data.length) continue;
    let top = 0;
    let prev = -1;
    for (let guard = 0; guard < 128; guard++) {
      if (cursor >= data.length) break;
      const delta = data[cursor++];
      if (delta === 255) break;
      if (prev >= 0 && delta <= prev) top += delta;
      else top = delta;
      prev = delta;
      if (cursor >= data.length) break;
      const length = data[cursor++];
      cursor++;
      for (let i = 0; i < length && cursor < data.length; i++) {
        const color = data[cursor++];
        const y = top + i;
        if (y >= 0 && y < h) {
          const p = color * 3;
          pix.set(x, y, palette[p] || 0, palette[p + 1] || 0, palette[p + 2] || 0, 255);
        }
      }
      cursor++;
    }
  }
  return pix;
}

function decodeFlat(data: Uint8Array, palette: Uint8Array): Pix {
  const pix = new Pix(64, 64);
  const count = Math.min(4096, data.length);
  for (let i = 0; i < count; i++) {
    const p = data[i] * 3;
    pix.rgba[i * 4] = palette[p] || 0;
    pix.rgba[i * 4 + 1] = palette[p + 1] || 0;
    pix.rgba[i * 4 + 2] = palette[p + 2] || 0;
    pix.rgba[i * 4 + 3] = 255;
  }
  return pix;
}

export class WadArt extends ArtStore {
  private readonly palette: Uint8Array;
  private readonly pnames: string[] = [];
  private readonly defs = new Map<string, TextureDef>();
  private readonly flatIndex = new Map<string, number>();

  constructor(private readonly wad: Wad) {
    super();
    this.palette = readPalette(wad);
    this.readPnames();
    this.readTextures("TEXTURE1");
    this.readTextures("TEXTURE2");
    this.readFlats();
    const sky = wad.find("SKY1");
    if (sky >= 0) {
      const pix = decodePatch(wad.lump(sky), this.palette);
      if (pix) this.sky = pix;
    }
  }

  getWall(name: string): Pix {
    const key = normName(name);
    if (!key || key === "-") return super.getWall(name);
    const cached = this.walls.get(key);
    if (cached) return cached;
    const pix = this.compose(key) ?? super.getWall(name);
    this.walls.set(key, pix);
    return pix;
  }

  getFlat(name: string): Pix {
    const key = normName(name);
    if (!key || key === "F_SKY1") return this.sky;
    const cached = this.flats.get(key);
    if (cached) return cached;
    const index = this.flatIndex.has(key) ? this.flatIndex.get(key)! : this.wad.find(key);
    let pix: Pix;
    if (index >= 0 && this.wad.lumps[index] && this.wad.lumps[index].size >= 4096) {
      pix = decodeFlat(this.wad.lump(index), this.palette);
    } else pix = super.getFlat(name);
    this.flats.set(key, pix);
    return pix;
  }

  getSprite(name: string): Pix | null {
    const key = normName(name);
    if (!key) return null;
    const cached = this.sprites.get(key);
    if (cached) return cached;
    const index = this.wad.find(key);
    if (index < 0) return null;
    const pix = decodePatch(this.wad.lump(index), this.palette);
    if (!pix) return null;
    this.sprites.set(key, pix);
    return pix;
  }

  private compose(name: string): Pix | null {
    const def = this.defs.get(name);
    if (!def) {
      const lump = this.wad.find(name);
      if (lump < 0) return null;
      return decodePatch(this.wad.lump(lump), this.palette);
    }
    if (def.w <= 0 || def.h <= 0 || def.w > 1024 || def.h > 1024) return null;
    const pix = new Pix(def.w, def.h);
    for (const patch of def.patches) {
      const patchName = this.pnames[patch.index];
      if (!patchName) continue;
      const lump = this.wad.find(patchName);
      if (lump < 0) continue;
      const image = decodePatch(this.wad.lump(lump), this.palette);
      if (!image) continue;
      for (let y = 0; y < image.h; y++) {
        for (let x = 0; x < image.w; x++) {
          const src = (y * image.w + x) * 4;
          if (image.rgba[src + 3] === 0) continue;
          pix.set(
            patch.x + x,
            patch.y + y,
            image.rgba[src],
            image.rgba[src + 1],
            image.rgba[src + 2],
            255
          );
        }
      }
    }
    return pix;
  }

  private readPnames(): void {
    const index = this.wad.find("PNAMES");
    if (index < 0) return;
    const data = this.wad.lump(index);
    if (data.length < 4) return;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const count = view.getInt32(0, true);
    for (let i = 0; i < count; i++) {
      const at = 4 + i * 8;
      if (at + 8 > data.length) break;
      this.pnames.push(readName(data, at));
    }
  }

  private readTextures(lumpName: string): void {
    const index = this.wad.find(lumpName);
    if (index < 0) return;
    const data = this.wad.lump(index);
    if (data.length < 4) return;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const count = view.getInt32(0, true);
    for (let i = 0; i < count; i++) {
      if (4 + (i + 1) * 4 > data.length) break;
      const offset = view.getInt32(4 + i * 4, true);
      if (offset < 0 || offset + 22 > data.length) continue;
      const name = readName(data, offset);
      const w = view.getInt16(offset + 12, true);
      const h = view.getInt16(offset + 14, true);
      const patchCount = view.getInt16(offset + 20, true);
      const patches: PatchRef[] = [];
      for (let p = 0; p < patchCount; p++) {
        const at = offset + 22 + p * 10;
        if (at + 6 > data.length) break;
        patches.push({
          x: view.getInt16(at, true),
          y: view.getInt16(at + 2, true),
          index: view.getInt16(at + 4, true),
        });
      }
      if (name) this.defs.set(name, { w, h, patches });
    }
  }

  private readFlats(): void {
    let on = false;
    this.wad.lumps.forEach((lump, index) => {
      if (
        lump.name === "F_START" ||
        lump.name === "FF_START" ||
        lump.name === "F1_START" ||
        lump.name === "F2_START"
      ) {
        on = true;
        return;
      }
      if (lump.name === "F_END" || lump.name === "FF_END" || lump.name === "F1_END" || lump.name === "F2_END") {
        on = false;
        return;
      }
      if (on && lump.size >= 4096) this.flatIndex.set(lump.name, index);
    });
  }
}

function readPalette(wad: Wad): Uint8Array {
  const index = wad.find("PLAYPAL");
  const palette = new Uint8Array(768);
  if (index >= 0) {
    const lump = wad.lump(index);
    palette.set(lump.subarray(0, Math.min(768, lump.length)));
    return palette;
  }
  for (let i = 0; i < 256; i++) {
    palette[i * 3] = i;
    palette[i * 3 + 1] = i;
    palette[i * 3 + 2] = i;
  }
  return palette;
}
