import { distToSegment, normAngle, rayCircle, raySegment, segmentsCross } from "./geom";
import { beep } from "./sfx";
import { ArtStore, builtinArt } from "./textures";
import {
  Actor,
  ActorKind,
  Attack,
  EYE_HEIGHT,
  Line,
  MAX_STEP,
  ML_BLOCKING,
  ML_BLOCKMONSTERS,
  ML_TWOSIDED,
  MoveIntent,
  Pickup,
  PLAYER_RADIUS,
  Player,
  RayHit,
  Sector,
  Side,
} from "./types";
import { RawMap, RawThing } from "./wad";

interface Def {
  kind: ActorKind;
  hp: number;
  speed: number;
  attack: Attack;
  sprite: string;
  color: [number, number, number];
  radius: number;
  height: number;
  pickup: Pickup | null;
}

const DEFS: { [type: number]: Def } = {
  3004: def("monster", 20, 60, "hitscan", "POSS", [90, 140, 80], 16, 56, null),
  9: def("monster", 30, 60, "hitscan", "SPOS", [70, 120, 70], 16, 56, null),
  3001: def("monster", 60, 75, "hitscan", "TROO", [170, 96, 64], 20, 56, null),
  3002: def("monster", 150, 110, "melee", "SARG", [190, 110, 130], 30, 56, null),
  58: def("monster", 150, 110, "melee", "SARG", [50, 50, 60], 30, 56, null),
  3005: def("monster", 400, 70, "hitscan", "HEAD", [190, 48, 48], 31, 56, null),
  3003: def("monster", 1000, 55, "hitscan", "BOSS", [130, 36, 36], 24, 64, null),
  65: def("monster", 70, 60, "hitscan", "CPOS", [80, 100, 70], 20, 56, null),
  3006: def("monster", 100, 100, "melee", "SKUL", [220, 100, 40], 16, 40, null),
  2035: def("barrel", 20, 0, "none", "BAR1", [140, 90, 40], 10, 32, null),
  2001: def("item", 1, 0, "none", "SHOT", [80, 80, 90], 20, 20, "shotgun"),
  2007: def("item", 1, 0, "none", "CLIP", [180, 160, 60], 20, 16, "clip"),
  2008: def("item", 1, 0, "none", "SHEL", [180, 80, 40], 20, 16, "shells"),
  2011: def("item", 1, 0, "none", "STIM", [40, 160, 40], 20, 16, "stim"),
  2012: def("item", 1, 0, "none", "MEDI", [20, 120, 20], 20, 20, "medi"),
  2014: def("item", 1, 0, "none", "BON1", [40, 200, 80], 16, 16, "bonus"),
  2015: def("item", 1, 0, "none", "BON2", [40, 80, 200], 16, 16, "armor"),
  2018: def("item", 1, 0, "none", "ARM1", [40, 180, 60], 20, 24, "green"),
};

const USE_DOORS = new Set([1, 26, 27, 28, 31, 32, 33, 34, 46, 61, 63, 117, 118]);
const WALK_DOORS = new Set([2, 86, 90, 103, 105]);
const USE_EXITS = new Set([11, 51]);
const WALK_EXITS = new Set([52, 124]);
const HURT = new Set([4, 5, 7, 11, 16]);

interface Door {
  sector: number;
  target: number;
  state: "opening" | "waiting" | "closing" | "idle";
  wait: number;
}

interface Body {
  x: number;
  y: number;
  z: number;
  radius: number;
  sector: number;
}

function def(
  kind: ActorKind,
  hp: number,
  speed: number,
  attack: Attack,
  sprite: string,
  color: [number, number, number],
  radius: number,
  height: number,
  pickup: Pickup | null
): Def {
  return { kind, hp, speed, attack, sprite, color, radius, height, pickup };
}

function onSkill(options: number): boolean {
  const bits = options & 7;
  return bits === 0 || (bits & 2) !== 0;
}

export class World {
  readonly lines: Line[] = [];
  readonly sides: Side[] = [];
  readonly sectors: Sector[] = [];
  readonly things: Actor[] = [];
  sectorLines: number[][] = [];
  readonly player: Player = {
    x: 64,
    y: 64,
    z: 0,
    angle: 0,
    velX: 0,
    velY: 0,
    radius: PLAYER_RADIUS,
    health: 100,
    armor: 0,
    ammo: 50,
    weapon: "pistol",
    hasShotgun: false,
    sector: 0,
    cooldown: 0,
  };
  intent: MoveIntent = { forward: 0, strafe: 0, turn: 0, run: false };
  message = "";
  messageTtl = 0;
  time = 0;
  kills = 0;
  items = 0;
  totalMonsters = 0;
  exited = false;
  private doors = new Map<number, Door>();
  private hurtAcc = 0;
  private seed = 1;

  constructor(readonly art: ArtStore, readonly mapName: string) {}

  say(text: string, ttl = 2.2): void {
    this.message = text;
    this.messageTtl = ttl;
  }

  eye(sector = this.player.sector): number {
    const floor = sector >= 0 && this.sectors[sector] ? this.sectors[sector].floor : this.player.z;
    return floor + EYE_HEIGHT;
  }

  sectorAt(x: number, y: number): number {
    let bestX = Infinity;
    let sector = -1;
    for (const line of this.lines) {
      if ((line.y1 > y) === (line.y2 > y)) continue;
      const span = line.y2 - line.y1;
      if (span === 0) continue;
      const xHit = line.x1 + ((y - line.y1) * (line.x2 - line.x1)) / span;
      if (xHit < x || xHit >= bestX) continue;
      bestX = xHit;
      const cross = (line.x2 - line.x1) * (y - line.y1) - (line.y2 - line.y1) * (x - line.x1);
      sector = cross < 0 ? line.frontSector : line.backSector;
    }
    return sector;
  }

  hit(sector: number, x: number, y: number, dx: number, dy: number, minT: number): RayHit | null {
    const ids = this.sectorLines[sector];
    if (!ids) return null;
    let best: RayHit | null = null;
    for (const id of ids) {
      const line = this.lines[id];
      const found = raySegment(x, y, dx, dy, line);
      if (!found || found.t <= minT) continue;
      if (!best || found.t < best.t) best = { t: found.t, u: found.u, line };
    }
    return best;
  }

  solidDistance(x: number, y: number, dx: number, dy: number): number {
    let sector = this.sectorAt(x, y);
    if (sector < 0) return 0;
    let minT = 0;
    for (let i = 0; i < 48; i++) {
      const found = this.hit(sector, x, y, dx, dy, minT);
      if (!found) return Infinity;
      const other = found.line.frontSector === sector ? found.line.backSector : found.line.frontSector;
      if (other < 0 || other === sector || this.blocksSight(sector, other)) return found.t;
      sector = other;
      minT = found.t + 1e-4;
    }
    return Infinity;
  }

  tryMove(dx: number, dy: number): boolean {
    return this.moveBody(this.player, dx, dy, false);
  }

  use(): void {
    if (this.player.health <= 0) return;
    const dx = Math.cos(this.player.angle);
    const dy = Math.sin(this.player.angle);
    let best: { t: number; line: Line } | null = null;
    for (const line of this.lines) {
      const found = raySegment(this.player.x, this.player.y, dx, dy, line);
      if (!found || found.t > 80) continue;
      if (!best || found.t < best.t) best = { t: found.t, line };
    }
    if (!best || !best.line.special) {
      this.say("NOTHING NEARBY", 0.8);
      return;
    }
    this.trigger(best.line, false);
  }

  fire(): void {
    const player = this.player;
    if (player.health <= 0 || player.cooldown > 0) return;
    if (player.ammo <= 0) {
      this.melee();
      player.cooldown = 0.4;
      return;
    }
    const shotgun = player.weapon === "shotgun";
    const pellets = shotgun ? 5 : 1;
    player.ammo -= 1;
    player.cooldown = shotgun ? 0.85 : 0.35;
    for (let i = 0; i < pellets; i++) {
      const spread = (this.rand() - 0.5) * (shotgun ? 0.2 : 0.02);
      this.shoot(player.angle + spread, shotgun ? 12 : 18);
    }
    beep(shotgun ? 90 : 180, shotgun ? 0.07 : 0.04, "square", 0.02);
  }

  step(dt: number): void {
    if (dt <= 0) return;
    this.time += dt;
    if (this.messageTtl > 0) {
      this.messageTtl -= dt;
      if (this.messageTtl <= 0) this.message = "";
    }
    this.tickDoors(dt);
    if (this.player.health > 0) this.movePlayer(dt);
    this.tickHazards(dt);
    this.collectItems();
    this.tickMonsters(dt);
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private blocksSight(src: number, dst: number): boolean {
    const a = this.sectors[src];
    const b = this.sectors[dst];
    if (!a || !b) return true;
    return Math.min(a.ceil, b.ceil) - Math.max(a.floor, b.floor) < 16;
  }

  private blocksMove(src: number, dst: number, monster: boolean, flags: number): boolean {
    if (dst < 0) return true;
    if (flags & ML_BLOCKING) return true;
    if (monster && flags & ML_BLOCKMONSTERS) return true;
    const a = this.sectors[src];
    const b = this.sectors[dst];
    if (!a || !b) return true;
    if (b.floor - a.floor > MAX_STEP) return true;
    if (b.ceil - b.floor < 48) return true;
    if (b.ceil - a.floor < 48) return true;
    return false;
  }

  private movePlayer(dt: number): void {
    const player = this.player;
    player.cooldown = Math.max(0, player.cooldown - dt);
    player.angle = normAngle(player.angle - this.intent.turn * 2.4 * dt);
    let forward = this.intent.forward;
    let strafe = this.intent.strafe;
    const mag = Math.hypot(forward, strafe);
    if (mag > 1) {
      forward /= mag;
      strafe /= mag;
    }
    const speed = this.intent.run ? 130 : 78;
    const fx = Math.cos(player.angle);
    const fy = Math.sin(player.angle);
    const wishX = (fx * forward + Math.sin(player.angle) * strafe) * speed;
    const wishY = (fy * forward - Math.cos(player.angle) * strafe) * speed;
    const blend = Math.min(1, dt * 10);
    player.velX += (wishX - player.velX) * blend;
    player.velY += (wishY - player.velY) * blend;
    this.slide(player, player.velX * dt, player.velY * dt, false);
  }

  private slide(body: Body, dx: number, dy: number, monster: boolean): void {
    if (this.moveBody(body, dx, dy, monster)) return;
    if (this.moveBody(body, dx, 0, monster)) return;
    this.moveBody(body, 0, dy, monster);
  }

  private moveBody(body: Body, dx: number, dy: number, monster: boolean): boolean {
    if (dx === 0 && dy === 0) return true;
    const nx = body.x + dx;
    const ny = body.y + dy;
    const src = this.sectorAt(body.x, body.y);
    if (src < 0) return false;
    const crossed: Line[] = [];
    for (const line of this.lines) {
      if (line.frontSector !== src && line.backSector !== src) continue;
      const near = distToSegment(nx, ny, line) < body.radius - 0.01;
      const crossedLine = segmentsCross(body.x, body.y, nx, ny, line);
      if (!near && !crossedLine) continue;
      const dst = line.frontSector === src ? line.backSector : line.frontSector;
      if (this.blocksMove(src, dst, monster, line.flags)) return false;
      if (crossedLine) crossed.push(line);
    }
    if (!this.clearOfActors(body, nx, ny, monster)) return false;
    const next = this.sectorAt(nx, ny);
    if (next < 0) return false;
    if (next !== src && this.blocksMove(src, next, monster, 0)) return false;
    body.x = nx;
    body.y = ny;
    body.z = this.sectors[next].floor;
    body.sector = next;
    if (!monster) {
      for (const line of crossed) if (line.special) this.trigger(line, true);
    }
    return true;
  }

  private clearOfActors(body: Body, nx: number, ny: number, monster: boolean): boolean {
    for (const other of this.things) {
      if (other.dead || other.kind === "item") continue;
      if (other === (body as unknown as Actor)) continue;
      const reach = body.radius + other.radius;
      const ox = other.x - nx;
      const oy = other.y - ny;
      if (ox * ox + oy * oy < reach * reach) return false;
    }
    if (monster && this.player.health > 0) {
      const reach = body.radius + this.player.radius;
      const ox = this.player.x - nx;
      const oy = this.player.y - ny;
      if (ox * ox + oy * oy < reach * reach) return false;
    }
    return true;
  }

  private tickHazards(dt: number): void {
    const sector = this.sectors[this.player.sector];
    if (!sector || !HURT.has(sector.special) || this.player.health <= 0) return;
    this.hurtAcc += dt;
    if (this.hurtAcc < 0.7) return;
    this.hurtAcc = 0;
    this.hurt(5);
    this.say("SLIME", 0.6);
  }

  private collectItems(): void {
    for (const actor of this.things) {
      if (actor.kind !== "item" || actor.dead || !actor.pickup) continue;
      const reach = this.player.radius + actor.radius;
      const ox = actor.x - this.player.x;
      const oy = actor.y - this.player.y;
      if (ox * ox + oy * oy > reach * reach) continue;
      this.take(actor);
    }
  }

  private take(actor: Actor): void {
    const player = this.player;
    switch (actor.pickup) {
      case "stim":
        player.health = Math.min(100, player.health + 10);
        this.say("STIMPACK");
        break;
      case "medi":
        player.health = Math.min(100, player.health + 25);
        this.say("MEDIKIT");
        break;
      case "bonus":
        player.health = Math.min(200, player.health + 1);
        this.say("HEALTH BONUS");
        break;
      case "armor":
        player.armor = Math.min(200, player.armor + 1);
        this.say("ARMOR BONUS");
        break;
      case "green":
        player.armor = Math.max(player.armor, 100);
        this.say("ARMOR");
        break;
      case "shotgun":
        player.weapon = "shotgun";
        player.hasShotgun = true;
        player.ammo = Math.min(200, player.ammo + 8);
        this.say("SHOTGUN");
        break;
      case "shells":
        player.ammo = Math.min(200, player.ammo + 4);
        this.say("SHELLS");
        break;
      case "clip":
        player.ammo = Math.min(200, player.ammo + 10);
        this.say("CLIP");
        break;
      default:
        return;
    }
    actor.dead = true;
    this.items += 1;
    beep(520, 0.06, "square", 0.02);
  }

  private tickMonsters(dt: number): void {
    if (this.player.health <= 0) return;
    for (const actor of this.things) {
      if (actor.kind !== "monster" || actor.dead) continue;
      actor.cooldown = Math.max(0, actor.cooldown - dt);
      const dx = this.player.x - actor.x;
      const dy = this.player.y - actor.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ndx = dx / dist;
      const ndy = dy / dist;
      const seen = dist < 900 && this.solidDistance(actor.x, actor.y, ndx, ndy) > dist - 8;
      if (!seen) continue;
      actor.angle = Math.atan2(dy, dx);
      const reach = actor.radius + this.player.radius + 4;
      if (actor.attack === "melee" && dist < reach + 10 && actor.cooldown <= 0) {
        this.hurt(12);
        actor.cooldown = 0.9;
      } else if (actor.attack === "hitscan" && dist < 520 && actor.cooldown <= 0) {
        this.hurt(8);
        actor.cooldown = 1.15;
        beep(80, 0.04, "square", 0.015);
      }
      if (dist > reach) this.slide(actor, ndx * actor.speed * dt, ndy * actor.speed * dt, true);
    }
  }

  private melee(): void {
    const dx = Math.cos(this.player.angle);
    const dy = Math.sin(this.player.angle);
    let best = 52;
    let victim: Actor | null = null;
    for (const actor of this.things) {
      if (actor.dead || actor.kind === "item") continue;
      const ox = actor.x - this.player.x;
      const oy = actor.y - this.player.y;
      const dist = Math.hypot(ox, oy);
      if (dist < best && ox * dx + oy * dy > 0) {
        best = dist;
        victim = actor;
      }
    }
    if (victim) {
      this.damageActor(victim, 10);
      beep(120, 0.04, "square", 0.02);
    } else this.say("OUT OF AMMO", 0.8);
  }

  private shoot(angle: number, damage: number): void {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let best = this.solidDistance(this.player.x, this.player.y, dx, dy);
    let victim: Actor | null = null;
    for (const actor of this.things) {
      if (actor.dead || actor.kind === "item") continue;
      const t = rayCircle(this.player.x, this.player.y, dx, dy, actor.x, actor.y, actor.radius);
      if (t !== null && t < best) {
        best = t;
        victim = actor;
      }
    }
    if (victim) this.damageActor(victim, damage);
  }

  private damageActor(actor: Actor, amount: number): void {
    if (actor.dead) return;
    actor.health -= amount;
    actor.cooldown = Math.max(actor.cooldown, 0.15);
    if (actor.health > 0) return;
    actor.health = 0;
    actor.dead = true;
    if (actor.kind === "monster") {
      this.kills += 1;
      this.say("MONSTER DOWN", 0.8);
    }
    if (actor.kind === "barrel") {
      this.say("BARREL EXPLODES", 1);
      beep(60, 0.12, "sawtooth", 0.03);
      this.splash(actor.x, actor.y, 128, 70, actor);
    }
  }

  private splash(x: number, y: number, radius: number, damage: number, source: Actor): void {
    if (Math.hypot(this.player.x - x, this.player.y - y) < radius) this.hurt(damage);
    for (const actor of this.things) {
      if (actor === source || actor.dead || actor.kind === "item") continue;
      if (Math.hypot(actor.x - x, actor.y - y) < radius) this.damageActor(actor, damage);
    }
  }

  hurt(amount: number): void {
    if (this.player.health <= 0) return;
    let damage = amount;
    if (this.player.armor > 0) {
      const absorb = Math.min(this.player.armor, Math.ceil(damage * 0.4));
      this.player.armor -= absorb;
      damage -= absorb;
    }
    this.player.health = Math.max(0, this.player.health - damage);
    beep(70, 0.08, "sawtooth", 0.02);
    if (this.player.health === 0) this.say("YOU DIED", 8);
  }

  private trigger(line: Line, fromWalk: boolean): void {
    const exit = fromWalk ? WALK_EXITS.has(line.special) : USE_EXITS.has(line.special) || WALK_EXITS.has(line.special);
    const door = fromWalk ? WALK_DOORS.has(line.special) : USE_DOORS.has(line.special) || WALK_DOORS.has(line.special);
    if (!exit && !door) {
      if (!fromWalk && line.special) this.say("NO RESPONSE", 0.8);
      return;
    }
    if (line.walked && (exit || fromWalk)) return;
    if (exit) {
      line.walked = true;
      this.exited = true;
      this.say("LEVEL COMPLETE", 4);
      beep(660, 0.12, "square", 0.02);
      return;
    }
    this.operateDoor(line);
    if (fromWalk) line.walked = true;
    beep(140, 0.06, "triangle", 0.02);
  }

  private operateDoor(line: Line): void {
    const ids =
      line.tag !== 0
        ? this.sectors.map((sector, index) => (sector.tag === line.tag ? index : -1)).filter((id) => id >= 0)
        : line.backSector >= 0
          ? [line.backSector]
          : [];
    if (!ids.length) {
      this.say("NO DOOR", 0.8);
      return;
    }
    for (const id of ids) this.toggleDoor(id);
  }

  private toggleDoor(id: number): void {
    const sector = this.sectors[id];
    if (!sector) return;
    const openAt = this.openHeight(id);
    const door = this.doors.get(id) ?? { sector: id, target: sector.ceil, state: "idle" as const, wait: 0 };
    if (sector.ceil > sector.floor + 32 && door.state !== "opening") {
      door.target = sector.floor;
      door.state = "closing";
    } else {
      door.target = openAt;
      door.state = "opening";
    }
    this.doors.set(id, door);
    this.say(door.state === "opening" ? "DOOR" : "DOOR CLOSING", 0.8);
  }

  private openHeight(sector: number): number {
    let best = Infinity;
    for (const id of this.sectorLines[sector] ?? []) {
      const line = this.lines[id];
      const other = line.frontSector === sector ? line.backSector : line.frontSector;
      if (other >= 0 && this.sectors[other]) best = Math.min(best, this.sectors[other].ceilHome);
    }
    const floor = this.sectors[sector].floor;
    if (!Number.isFinite(best)) best = Math.max(this.sectors[sector].ceilHome, floor + 96);
    return Math.max(floor + 16, best - 4);
  }

  private tickDoors(dt: number): void {
    const speed = 140 * dt;
    for (const door of this.doors.values()) {
      const sector = this.sectors[door.sector];
      if (!sector) continue;
      if (door.state === "opening") {
        sector.ceil = Math.min(door.target, sector.ceil + speed);
        if (sector.ceil >= door.target - 0.5) {
          sector.ceil = door.target;
          door.state = "waiting";
          door.wait = 3;
        }
      } else if (door.state === "waiting") {
        door.wait -= dt;
        if (door.wait <= 0) {
          door.state = "closing";
          door.target = sector.floor;
        }
      } else if (door.state === "closing") {
        if (this.player.health > 0 && this.player.sector === door.sector && sector.ceil < this.player.z + 52) {
          door.state = "opening";
          door.target = this.openHeight(door.sector);
          continue;
        }
        sector.ceil = Math.max(door.target, sector.ceil - speed);
        if (sector.ceil <= door.target + 0.5) {
          sector.ceil = door.target;
          door.state = "idle";
        }
      }
    }
  }
}

export function worldFromRaw(map: RawMap, art: ArtStore): World {
  const world = new World(art, map.name);
  for (const sector of map.sectors) {
    world.sectors.push({
      floor: sector.floor,
      ceil: sector.ceil,
      floorHome: sector.floor,
      ceilHome: sector.ceil,
      floorTex: sector.floorTex,
      ceilTex: sector.ceilTex,
      light: sector.light,
      special: sector.special,
      tag: sector.tag,
    });
  }
  for (const side of map.sides) {
    const sector = side.sector >= 0 && side.sector < world.sectors.length ? side.sector : 0;
    world.sides.push({
      xOff: side.xOff,
      yOff: side.yOff,
      top: side.top,
      mid: side.mid,
      bot: side.bot,
      sector,
    });
    art.getWall(side.top);
    art.getWall(side.mid);
    art.getWall(side.bot);
  }
  for (const sector of world.sectors) {
    art.getFlat(sector.floorTex);
    art.getFlat(sector.ceilTex);
  }
  map.lines.forEach((line) => {
    const a = map.vertices[line.v1];
    const b = map.vertices[line.v2];
    const front = world.sides[line.side0];
    if (!a || !b || !front) return;
    const back = line.side1 >= 0 ? world.sides[line.side1] : undefined;
    world.lines.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      flags: line.flags,
      special: line.special,
      tag: line.tag,
      front: line.side0,
      back: back ? line.side1 : -1,
      frontSector: front.sector,
      backSector: back ? back.sector : -1,
      length: Math.hypot(b.x - a.x, b.y - a.y) || 1,
      walked: false,
    });
  });
  world.sectorLines = world.sectors.map(() => []);
  world.lines.forEach((line, index) => {
    if (world.sectorLines[line.frontSector]) world.sectorLines[line.frontSector].push(index);
    if (line.backSector >= 0 && world.sectorLines[line.backSector]) world.sectorLines[line.backSector].push(index);
  });
  let start: RawThing | null = null;
  for (const thing of map.things) {
    if (thing.type === 1) start = thing;
    if (thing.type === 1 || thing.type === 2 || thing.type === 3 || thing.type === 4 || thing.type === 11) continue;
    if ((thing.options & 16) !== 0 || !onSkill(thing.options)) continue;
    spawn(world, thing);
  }
  if (start) {
    world.player.x = start.x;
    world.player.y = start.y;
    world.player.angle = normAngle((start.angle * Math.PI) / 180);
  }
  world.player.sector = world.sectorAt(world.player.x, world.player.y);
  if (world.player.sector >= 0) world.player.z = world.sectors[world.player.sector].floor;
  for (const actor of world.things) {
    art.pickSprite(actor.sprite, "A");
    art.pickSprite(actor.sprite, "B");
  }
  world.say(map.name === "HANGAR" ? "OPEN THE DOOR. EAST SWITCH EXITS." : "MAP " + map.name, 4);
  return world;
}

function spawn(world: World, thing: RawThing): void {
  const info = DEFS[thing.type];
  if (!info) return;
  const sector = world.sectorAt(thing.x, thing.y);
  const actor: Actor = {
    kind: info.kind,
    type: thing.type,
    x: thing.x,
    y: thing.y,
    z: sector >= 0 ? world.sectors[sector].floor : 0,
    angle: (thing.angle * Math.PI) / 180,
    radius: info.radius,
    height: info.height,
    health: info.hp,
    speed: info.speed,
    cooldown: 0.4,
    sprite: info.sprite,
    color: info.color,
    attack: info.attack,
    pickup: info.pickup,
    dead: false,
    sector: sector < 0 ? 0 : sector,
  };
  world.things.push(actor);
  if (info.kind === "monster") world.totalMonsters += 1;
}

export function hangarRaw(): RawMap {
  const vertices: Array<{ x: number; y: number }> = [];
  const sides: RawMap["sides"] = [];
  const lines: RawMap["lines"] = [];
  const sectors: RawMap["sectors"] = [
    { floor: 0, ceil: 128, floorTex: "FLOOR", ceilTex: "CEIL", light: 200, special: 0, tag: 0 },
    { floor: 0, ceil: 0, floorTex: "FLOOR", ceilTex: "CEIL", light: 144, special: 0, tag: 0 },
    { floor: 0, ceil: 128, floorTex: "FLOOR", ceilTex: "CEIL", light: 176, special: 0, tag: 0 },
    { floor: 16, ceil: 128, floorTex: "PFLOOR", ceilTex: "CEIL", light: 208, special: 0, tag: 0 },
  ];
  function side(sector: number, mid = "", top = "", bot = ""): number {
    sides.push({ xOff: 0, yOff: 0, top, mid, bot, sector });
    return sides.length - 1;
  }
  function wall(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    frontSector: number,
    backSector: number,
    tex: { mid?: string; top?: string; bot?: string },
    special = 0
  ): void {
    const v1 = vertices.push({ x: ax, y: ay }) - 1;
    const v2 = vertices.push({ x: bx, y: by }) - 1;
    lines.push({
      v1,
      v2,
      flags: backSector >= 0 ? ML_TWOSIDED : 0,
      special,
      tag: 0,
      side0: side(frontSector, tex.mid ?? "", tex.top ?? "", tex.bot ?? ""),
      side1: backSector >= 0 ? side(backSector, tex.mid ?? "", tex.top ?? "", tex.bot ?? "") : -1,
    });
  }
  wall(0, 0, 0, 384, 0, -1, { mid: "STARTAN" });
  wall(0, 384, 512, 384, 0, -1, { mid: "STARTAN" });
  wall(512, 384, 512, 240, 0, -1, { mid: "STARTAN" });
  wall(512, 240, 512, 144, 0, 1, { top: "DOOR" }, 1);
  wall(512, 144, 512, 0, 0, -1, { mid: "STARTAN" });
  wall(512, 0, 0, 0, 0, -1, { mid: "STARTAN" });
  wall(512, 240, 544, 240, 1, -1, { mid: "JAMB" });
  wall(544, 144, 544, 240, 2, 1, { top: "DOOR" }, 1);
  wall(544, 144, 512, 144, 1, -1, { mid: "JAMB" });
  wall(544, 0, 544, 144, 2, -1, { mid: "BRICK" });
  wall(544, 240, 544, 384, 2, -1, { mid: "BRICK" });
  wall(544, 384, 1024, 384, 2, -1, { mid: "BRICK" });
  wall(1024, 384, 1024, 240, 2, -1, { mid: "BRICK" });
  wall(1024, 240, 1024, 160, 2, -1, { mid: "EXIT" }, 11);
  wall(1024, 160, 1024, 0, 2, -1, { mid: "BRICK" });
  wall(1024, 0, 544, 0, 2, -1, { mid: "BRICK" });
  wall(720, 80, 720, 240, 3, 2, { bot: "STEP" });
  wall(720, 240, 900, 240, 3, 2, { bot: "STEP" });
  wall(900, 240, 900, 80, 3, 2, { bot: "STEP" });
  wall(900, 80, 720, 80, 3, 2, { bot: "STEP" });
  return {
    name: "HANGAR",
    vertices,
    sides,
    lines,
    sectors,
    things: [
      { x: 128, y: 192, angle: 0, type: 1, options: 7 },
      { x: 220, y: 210, angle: 0, type: 2001, options: 7 },
      { x: 220, y: 150, angle: 0, type: 2011, options: 7 },
      { x: 280, y: 230, angle: 0, type: 2014, options: 7 },
      { x: 760, y: 300, angle: 180, type: 3004, options: 7 },
      { x: 880, y: 140, angle: 180, type: 3001, options: 7 },
      { x: 700, y: 210, angle: 0, type: 2035, options: 7 },
      { x: 810, y: 160, angle: 0, type: 2012, options: 7 },
    ],
  };
}

export function buildHangar(): World {
  return worldFromRaw(hangarRaw(), builtinArt());
}
