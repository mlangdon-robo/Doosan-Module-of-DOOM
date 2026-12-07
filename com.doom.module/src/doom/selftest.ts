import { renderFrame } from "./render";
import { builtinArt } from "./textures";
import { wadFromBuffer } from "./wad";
import { WadArt } from "./wadart";
import { buildHangar, worldFromRaw } from "./world";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function pixel(buf: Uint8ClampedArray, width: number, x: number, y: number): [number, number, number] {
  const o = (y * width + x) * 4;
  return [buf[o], buf[o + 1], buf[o + 2]];
}

function nameBytes(name: string): number[] {
  const bytes = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < name.length && i < 8; i++) bytes[i] = name.charCodeAt(i);
  return bytes;
}

function buildTestWad(): Uint8Array {
  const lumps: Array<{ name: string; data: Uint8Array }> = [];
  const palette = new Uint8Array(768);
  palette[3] = 220;
  palette[7] = 180;
  palette[11] = 200;
  lumps.push({ name: "PLAYPAL", data: palette });

  const pnames = new Uint8Array(12);
  new DataView(pnames.buffer).setInt32(0, 1, true);
  pnames.set(nameBytes("WALL"), 4);
  lumps.push({ name: "PNAMES", data: pnames });

  const patch = redPatch();
  lumps.push({ name: "WALL", data: patch });
  lumps.push({ name: "TEXTURE1", data: texture1() });
  lumps.push({ name: "F_START", data: new Uint8Array(0) });
  lumps.push({ name: "FLOOR", data: flat(2) });
  lumps.push({ name: "CEIL", data: flat(3) });
  lumps.push({ name: "F_END", data: new Uint8Array(0) });
  lumps.push({ name: "E1M1", data: new Uint8Array(0) });
  lumps.push({ name: "THINGS", data: things() });
  lumps.push({ name: "LINEDEFS", data: linedefs() });
  lumps.push({ name: "SIDEDEFS", data: sidedefs() });
  lumps.push({ name: "VERTEXES", data: vertices() });
  lumps.push({ name: "SECTORS", data: sectors() });
  return pack(lumps);
}

function redPatch(): Uint8Array {
  const w = 8;
  const h = 8;
  const header = 8 + w * 4;
  const col = 5 + h;
  const data = new Uint8Array(header + w * col);
  const view = new DataView(data.buffer);
  view.setInt16(0, w, true);
  view.setInt16(2, h, true);
  for (let x = 0; x < w; x++) {
    const at = header + x * col;
    view.setInt32(8 + x * 4, at, true);
    data[at] = 0;
    data[at + 1] = h;
    data[at + 2] = 0;
    for (let y = 0; y < h; y++) data[at + 3 + y] = 1;
    data[at + 3 + h] = 0;
    data[at + 4 + h] = 255;
  }
  return data;
}

function texture1(): Uint8Array {
  const data = new Uint8Array(8 + 22 + 10);
  const view = new DataView(data.buffer);
  view.setInt32(0, 1, true);
  view.setInt32(4, 8, true);
  data.set(nameBytes("WALL"), 8);
  view.setInt16(20, 8, true);
  view.setInt16(22, 8, true);
  view.setInt16(28, 1, true);
  return data;
}

function flat(index: number): Uint8Array {
  const data = new Uint8Array(4096);
  data.fill(index);
  return data;
}

function things(): Uint8Array {
  const data = new Uint8Array(10);
  const view = new DataView(data.buffer);
  view.setInt16(0, 128, true);
  view.setInt16(2, 128, true);
  view.setInt16(4, 0, true);
  view.setUint16(6, 1, true);
  view.setUint16(8, 7, true);
  return data;
}

function linedefs(): Uint8Array {
  const verts = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ];
  const data = new Uint8Array(verts.length * 14);
  const view = new DataView(data.buffer);
  verts.forEach((pair, index) => {
    const at = index * 14;
    view.setUint16(at, pair[0], true);
    view.setUint16(at + 2, pair[1], true);
    view.setUint16(at + 10, index, true);
    view.setUint16(at + 12, 65535, true);
  });
  return data;
}

function sidedefs(): Uint8Array {
  const data = new Uint8Array(4 * 30);
  for (let i = 0; i < 4; i++) {
    const at = i * 30;
    data.set(nameBytes("-"), at + 4);
    data.set(nameBytes("-"), at + 12);
    data.set(nameBytes("WALL"), at + 20);
  }
  return data;
}

function vertices(): Uint8Array {
  const coords = [0, 0, 0, 256, 256, 256, 256, 0];
  const data = new Uint8Array(16);
  const view = new DataView(data.buffer);
  for (let i = 0; i < coords.length; i += 2) {
    view.setInt16(i * 2, coords[i], true);
    view.setInt16(i * 2 + 2, coords[i + 1], true);
  }
  return data;
}

function sectors(): Uint8Array {
  const data = new Uint8Array(26);
  const view = new DataView(data.buffer);
  view.setInt16(2, 80, true);
  data.set(nameBytes("FLOOR"), 4);
  data.set(nameBytes("CEIL"), 12);
  view.setInt16(20, 255, true);
  return data;
}

function pack(lumps: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  let size = 12;
  for (const lump of lumps) size += lump.data.length;
  const dir = size;
  size += lumps.length * 16;
  const out = new Uint8Array(size);
  out.set([73, 87, 65, 68], 0);
  const view = new DataView(out.buffer);
  view.setInt32(4, lumps.length, true);
  view.setInt32(8, dir, true);
  let cursor = 12;
  lumps.forEach((lump, index) => {
    out.set(lump.data, cursor);
    const at = dir + index * 16;
    view.setInt32(at, cursor, true);
    view.setInt32(at + 4, lump.data.length, true);
    out.set(nameBytes(lump.name), at + 8);
    cursor += lump.data.length;
  });
  return out;
}

function testHangar(): void {
  const world = buildHangar();
  assert(world.sectorAt(128, 192) === 0, "start room sector");
  assert(world.sectorAt(528, 192) === 1, "door sector");
  assert(world.sectorAt(600, 192) === 2, "arena sector");
  assert(world.sectorAt(810, 160) === 3, "platform sector");
  assert(world.totalMonsters === 2, "two monsters");
  assert(world.player.sector === 0, "player starts in the hangar");

  world.player.x = 480;
  world.player.y = 192;
  for (let i = 0; i < 20; i++) world.tryMove(8, 0);
  assert(world.player.x < 502, "closed door blocks the player, x=" + world.player.x);

  const door = buildHangar();
  assert(door.sectors[1].ceil === 0, "door starts shut");
  door.player.x = 470;
  door.player.y = 192;
  door.player.angle = 0;
  door.use();
  for (let i = 0; i < 30; i++) door.step(1 / 30);
  assert(door.sectors[1].ceil > 100, "use opens the door, ceil=" + door.sectors[1].ceil);

  const fight = buildHangar();
  const zombie = fight.things.find((thing) => thing.type === 3004);
  assert(!!zombie, "zombie exists");
  fight.player.x = zombie!.x - 70;
  fight.player.y = zombie!.y;
  fight.player.angle = 0;
  fight.player.sector = fight.sectorAt(fight.player.x, fight.player.y);
  const before = zombie!.health;
  fight.fire();
  assert(zombie!.health < before, "hitscan damages the monster in front");

  const exit = buildHangar();
  exit.player.x = 990;
  exit.player.y = 200;
  exit.player.angle = 0;
  exit.use();
  assert(exit.exited, "east switch exits");

  const buf = new Uint8ClampedArray(160 * 100 * 4);
  const view = buildHangar();
  renderFrame(
    view,
    { x: view.player.x, y: view.player.y, angle: 0, eyeZ: view.eye(), sector: view.player.sector },
    buf,
    160,
    100,
    false
  );
  const tones = new Set<number>();
  for (let i = 0; i < buf.length; i += 16) tones.add(buf[i]);
  assert(tones.size > 4, "hangar frame has more than one color");

  const stress = buildHangar();
  stress.intent = { forward: 1, strafe: 0.25, turn: 0.5, run: true };
  for (let i = 0; i < 180; i++) stress.step(1 / 35);
  assert(Number.isFinite(stress.player.x) && Number.isFinite(stress.player.y), "movement stays finite");
  assert(stress.player.health >= 0 && stress.player.health <= 200, "health stays in range");
}

function testWad(): void {
  const wad = wadFromBuffer(buildTestWad());
  assert(wad.kind === "IWAD", "wad kind");
  assert(wad.maps().join() === "E1M1", "map list");
  const map = wad.readMap("E1M1");
  assert(map.lines.length === 4, "four linedefs");
  assert(map.sectors[0].ceil === 80, "ceiling height");
  const art = new WadArt(wad);
  const world = worldFromRaw(map, art);
  assert(world.sectorAt(128, 128) === 0, "parsed room contains the player");
  const width = 160;
  const height = 100;
  const buf = new Uint8ClampedArray(width * height * 4);
  renderFrame(
    world,
    { x: 128, y: 128, angle: 0, eyeZ: 41, sector: 0 },
    buf,
    width,
    height,
    false
  );
  const center = pixel(buf, width, 80, 50);
  const top = pixel(buf, width, 80, 2);
  const bottom = pixel(buf, width, 80, 96);
  assert(center[0] > 100 && center[1] < 40, "center column is the red wall " + center.join(","));
  assert(top[2] > 80, "top of the column is the blue ceiling " + top.join(","));
  assert(bottom[1] > 80, "bottom of the column is the green floor " + bottom.join(","));
  assert(builtinArt().getWall("DOOR").w === 96, "builtin door texture");
}

function installPlatform(): {
  creator:
    | ((info: Record<string, unknown>) => {
        getModuleScreen(id: string): unknown;
        getModuleService(id: string): unknown;
      })
    | null;
} {
  const host = globalThis as any;
  const windowHost: any = host.window ?? {};
  host.window = windowHost;
  windowHost.logger = { debug() {}, info() {}, warn() {}, error() {} };
  windowHost.environment = {};
  windowHost.Dialog = function Dialog() {};
  windowHost.DialogBuilder = function DialogBuilder() {};
  windowHost.BoardDialog = function BoardDialog() {};
  windowHost.BoardDialogBuilder = function BoardDialogBuilder() {};
  windowHost.Toast = {};
  windowHost.Snackbar = {};
  windowHost.SnackbarBuilder = function SnackbarBuilder() {};
  host.document = { currentScript: { src: "index.bundle.js" } };
  windowHost.document = host.document;
  const registered: {
    creator:
      | ((info: Record<string, unknown>) => {
          getModuleScreen(id: string): unknown;
          getModuleService(id: string): unknown;
        })
      | null;
  } = { creator: null };
  windowHost.registerModuleMainClassCreator = (_script: unknown, creator: typeof registered.creator) => {
    registered.creator = creator;
    return true;
  };
  return registered;
}

async function testModule(): Promise<void> {
  const registered = installPlatform();
  await import("../index");
  const create = registered.creator;
  assert(!!create, "index.tsx registered a module class with the platform");
  const module = create!({});
  assert(!!module.getModuleScreen("DoomScreen"), "DoomScreen is published");
  assert(module.getModuleScreen("missing") === null, "unknown screens are rejected");
  assert(!!module.getModuleService("DoomService"), "DoomService is published");
}

testHangar();
testWad();
testModule()
  .then(() => {
    console.log("selftest ok");
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
