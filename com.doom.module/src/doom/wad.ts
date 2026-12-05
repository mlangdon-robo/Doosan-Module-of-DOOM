import { normName } from "./types";

export interface Lump {
  name: string;
  offset: number;
  size: number;
}

export interface RawSide {
  xOff: number;
  yOff: number;
  top: string;
  mid: string;
  bot: string;
  sector: number;
}

export interface RawLine {
  v1: number;
  v2: number;
  flags: number;
  special: number;
  tag: number;
  side0: number;
  side1: number;
}

export interface RawSector {
  floor: number;
  ceil: number;
  floorTex: string;
  ceilTex: string;
  light: number;
  special: number;
  tag: number;
}

export interface RawThing {
  x: number;
  y: number;
  angle: number;
  type: number;
  options: number;
}

export interface RawMap {
  name: string;
  vertices: Array<{ x: number; y: number }>;
  sides: RawSide[];
  lines: RawLine[];
  sectors: RawSector[];
  things: RawThing[];
}

const MAP_NAME = /^(E[0-9]M[0-9]|MAP[0-9][0-9])$/;

function readName(bytes: Uint8Array, offset: number): string {
  let end = offset;
  const stop = Math.min(offset + 8, bytes.length);
  while (end < stop && bytes[end] !== 0) end++;
  let text = "";
  for (let i = offset; i < end; i++) text += String.fromCharCode(bytes[i]);
  return normName(text);
}

export class Wad {
  readonly kind: string;
  readonly lumps: Lump[];

  constructor(readonly bytes: Uint8Array) {
    if (bytes.length < 12) throw new Error("WAD is too small to be a Doom wad.");
    this.kind = readName(bytes, 0).slice(0, 4);
    if (this.kind !== "IWAD" && this.kind !== "PWAD") {
      throw new Error("File is not an IWAD or PWAD.");
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getInt32(4, true);
    const dir = view.getInt32(8, true);
    if (count < 0 || dir < 12 || dir + count * 16 > bytes.length) {
      throw new Error("WAD directory is outside the file.");
    }
    this.lumps = [];
    for (let i = 0; i < count; i++) {
      const at = dir + i * 16;
      this.lumps.push({
        offset: view.getInt32(at, true),
        size: view.getInt32(at + 4, true),
        name: readName(bytes, at + 8),
      });
    }
  }

  lump(index: number): Uint8Array {
    const lump = this.lumps[index];
    if (!lump) throw new Error("Missing WAD lump.");
    const start = lump.offset;
    const end = start + lump.size;
    if (start < 0 || end > this.bytes.length) throw new Error(`Lump ${lump.name} is out of range.`);
    return this.bytes.subarray(start, end);
  }

  find(name: string): number {
    const key = normName(name);
    for (let i = 0; i < this.lumps.length; i++) {
      if (this.lumps[i].name === key) return i;
    }
    return -1;
  }

  maps(): string[] {
    const names: string[] = [];
    for (const lump of this.lumps) {
      if (MAP_NAME.test(lump.name)) names.push(lump.name);
    }
    return names;
  }

  readMap(name: string): RawMap {
    const key = normName(name);
    const marker = this.lumps.findIndex((lump) => lump.name === key);
    if (marker < 0) throw new Error(`Map ${key} was not found.`);
    const near = (lumpName: string): Uint8Array => {
      for (let i = marker + 1; i < Math.min(this.lumps.length, marker + 16); i++) {
        if (MAP_NAME.test(this.lumps[i].name)) break;
        if (this.lumps[i].name === lumpName) return this.lump(i);
      }
      throw new Error(`Map ${key} is missing ${lumpName}.`);
    };
    const vertices = readVertices(near("VERTEXES"));
    const sectors = readSectors(near("SECTORS"));
    const sides = readSides(near("SIDEDEFS"));
    const lines = readLines(near("LINEDEFS"));
    const things = readThings(near("THINGS"));
    for (const line of lines) {
      if (line.v1 < 0 || line.v2 < 0 || line.v1 >= vertices.length || line.v2 >= vertices.length) {
        throw new Error(`Map ${key} has a linedef with a bad vertex.`);
      }
      if (line.side0 < 0 || line.side0 >= sides.length) {
        throw new Error(`Map ${key} has a linedef with a bad sidedef.`);
      }
    }
    return { name: key, vertices, sides, lines, sectors, things };
  }
}

function readVertices(data: Uint8Array): Array<{ x: number; y: number }> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out = [];
  for (let i = 0; i + 4 <= data.length; i += 4) {
    out.push({ x: view.getInt16(i, true), y: view.getInt16(i + 2, true) });
  }
  return out;
}

function readSectors(data: Uint8Array): RawSector[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out: RawSector[] = [];
  for (let i = 0; i + 26 <= data.length; i += 26) {
    out.push({
      floor: view.getInt16(i, true),
      ceil: view.getInt16(i + 2, true),
      floorTex: readName(data, i + 4),
      ceilTex: readName(data, i + 12),
      light: view.getInt16(i + 20, true),
      special: view.getInt16(i + 22, true),
      tag: view.getInt16(i + 24, true),
    });
  }
  return out;
}

function readSides(data: Uint8Array): RawSide[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out: RawSide[] = [];
  for (let i = 0; i + 30 <= data.length; i += 30) {
    out.push({
      xOff: view.getInt16(i, true),
      yOff: view.getInt16(i + 2, true),
      top: readName(data, i + 4),
      bot: readName(data, i + 12),
      mid: readName(data, i + 20),
      sector: view.getInt16(i + 28, true),
    });
  }
  return out;
}

function readLines(data: Uint8Array): RawLine[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out: RawLine[] = [];
  for (let i = 0; i + 14 <= data.length; i += 14) {
    out.push({
      v1: view.getUint16(i, true),
      v2: view.getUint16(i + 2, true),
      flags: view.getUint16(i + 4, true),
      special: view.getUint16(i + 6, true),
      tag: view.getUint16(i + 8, true),
      side0: view.getUint16(i + 10, true),
      side1: view.getUint16(i + 12, true) === 65535 ? -1 : view.getUint16(i + 12, true),
    });
  }
  return out;
}

function readThings(data: Uint8Array): RawThing[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out: RawThing[] = [];
  for (let i = 0; i + 10 <= data.length; i += 10) {
    out.push({
      x: view.getInt16(i, true),
      y: view.getInt16(i + 2, true),
      angle: view.getInt16(i + 4, true),
      type: view.getUint16(i + 6, true),
      options: view.getUint16(i + 8, true),
    });
  }
  return out;
}

export function wadFromBuffer(buffer: ArrayBuffer | Uint8Array): Wad {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Wad(copy);
}
