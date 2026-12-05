import { normAngle } from "./geom";
import { renderFrame } from "./render";
import { beep } from "./sfx";
import { builtinArt } from "./textures";
import { Camera, EYE_HEIGHT } from "./types";
import { wadFromBuffer, Wad } from "./wad";
import { WadArt } from "./wadart";
import { hangarRaw, World, worldFromRaw } from "./world";

export interface InputState {
  forward: number;
  strafe: number;
  turn: number;
  run: boolean;
  fire: boolean;
  use: boolean;
}

export type PlayMode = "title" | "play" | "dead" | "complete";

export interface Hud {
  mode: PlayMode;
  mapName: string;
  maps: string[];
  wadLabel: string;
  health: number;
  armor: number;
  ammo: number;
  weapon: string;
  hasShotgun: boolean;
  kills: number;
  total: number;
  items: number;
  time: number;
  message: string;
  fps: number;
  automap: boolean;
}

export class DoomEngine {
  world: World;
  mode: PlayMode = "title";
  automap = false;
  mapNames: string[] = ["HANGAR"];
  wadLabel = "Built-in hangar";
  private wad: Wad | null = null;
  private art = builtinArt();
  private factory: () => World;
  private titleAngle = 0;
  private pulseFire = false;
  private pulseUse = false;
  private wasFire = false;
  private wasUse = false;
  private fps = 0;

  constructor() {
    const art = this.art;
    this.factory = () => worldFromRaw(hangarRaw(), art);
    this.world = this.factory();
  }

  loadWad(buffer: ArrayBuffer | Uint8Array): void {
    const wad = wadFromBuffer(buffer);
    const maps = wad.maps();
    if (!maps.length) throw new Error("That WAD has no Doom maps.");
    this.wad = wad;
    this.art = new WadArt(wad);
    this.mapNames = maps;
    this.wadLabel = wad.kind + " · " + maps.length + (maps.length === 1 ? " map" : " maps");
    const art = this.art;
    const first = maps[0];
    this.factory = () => worldFromRaw(wad.readMap(first), art);
    this.world = this.factory();
    this.mode = "title";
    beep(440, 0.05, "square", 0.02);
  }

  playBuiltin(): void {
    this.art = builtinArt();
    const art = this.art;
    this.factory = () => worldFromRaw(hangarRaw(), art);
    this.restart();
  }

  playMap(name: string): void {
    if (!this.wad || name === "HANGAR") {
      this.playBuiltin();
      return;
    }
    const wad = this.wad;
    const art = this.art;
    const mapName = name;
    this.factory = () => worldFromRaw(wad.readMap(mapName), art);
    this.restart();
  }

  restart(): void {
    this.world = this.factory();
    this.mode = "play";
    this.wasFire = false;
    this.wasUse = false;
    this.pulseFire = false;
    this.pulseUse = false;
  }

  nextMap(): void {
    const index = this.mapNames.indexOf(this.world.mapName);
    const next = this.mapNames[index + 1];
    if (next && this.wad) this.playMap(next);
    else this.restart();
  }

  pressFire(): void {
    this.pulseFire = true;
  }

  pressUse(): void {
    this.pulseUse = true;
  }

  toggleMap(): void {
    this.automap = !this.automap;
  }

  setWeapon(weapon: "pistol" | "shotgun"): void {
    if (weapon === "shotgun" && !this.world.player.hasShotgun) return;
    this.world.player.weapon = weapon;
  }

  frame(dt: number, input: InputState): void {
    const step = Math.max(0, Math.min(0.05, dt));
    if (step > 0) this.fps = this.fps * 0.9 + (1 / step) * 0.1;
    if (this.mode === "title") {
      this.titleAngle = normAngle(this.titleAngle + step * 0.28);
      return;
    }
    const fire = input.fire || this.pulseFire;
    const use = input.use || this.pulseUse;
    this.pulseFire = false;
    this.pulseUse = false;
    if (this.mode === "play") {
      if (fire && !this.wasFire) this.world.fire();
      if (use && !this.wasUse) this.world.use();
      this.world.intent = {
        forward: input.forward,
        strafe: input.strafe,
        turn: input.turn,
        run: input.run,
      };
      this.world.step(step);
      if (this.world.player.health <= 0) this.mode = "dead";
      else if (this.world.exited) this.mode = "complete";
    } else {
      this.world.intent = { forward: 0, strafe: 0, turn: 0, run: false };
    }
    this.wasFire = fire;
    this.wasUse = use;
  }

  camera(): Camera {
    const player = this.world.player;
    const angle = this.mode === "title" ? this.titleAngle : player.angle;
    const sector = this.world.sectorAt(player.x, player.y);
    const floor = sector >= 0 && this.world.sectors[sector] ? this.world.sectors[sector].floor : player.z;
    return {
      x: player.x,
      y: player.y,
      angle,
      eyeZ: floor + EYE_HEIGHT,
      sector: sector >= 0 ? sector : player.sector,
    };
  }

  paint(buf: Uint8ClampedArray, width: number, height: number): void {
    renderFrame(this.world, this.camera(), buf, width, height, this.automap && this.mode !== "title");
  }

  snapshot(): Hud {
    const player = this.world.player;
    return {
      mode: this.mode,
      mapName: this.world.mapName,
      maps: this.mapNames.slice(),
      wadLabel: this.wadLabel,
      health: Math.ceil(player.health),
      armor: Math.ceil(player.armor),
      ammo: player.ammo,
      weapon: player.weapon,
      hasShotgun: player.hasShotgun,
      kills: this.world.kills,
      total: this.world.totalMonsters,
      items: this.world.items,
      time: this.world.time,
      message: this.world.message,
      fps: Math.round(this.fps),
      automap: this.automap,
    };
  }
}
