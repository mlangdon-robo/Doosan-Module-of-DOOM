export const ML_BLOCKING = 1;
export const ML_BLOCKMONSTERS = 2;
export const ML_TWOSIDED = 4;
export const ML_DONTPEGTOP = 8;
export const ML_DONTPEGBOTTOM = 16;

export const PLAYER_RADIUS = 16;
export const PLAYER_HEIGHT = 56;
export const EYE_HEIGHT = 41;
export const MAX_STEP = 24;

export interface Side {
  xOff: number;
  yOff: number;
  top: string;
  mid: string;
  bot: string;
  sector: number;
}

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  flags: number;
  special: number;
  tag: number;
  front: number;
  back: number;
  frontSector: number;
  backSector: number;
  length: number;
  walked: boolean;
}

export interface Sector {
  floor: number;
  ceil: number;
  floorHome: number;
  ceilHome: number;
  floorTex: string;
  ceilTex: string;
  light: number;
  special: number;
  tag: number;
}

export type ActorKind = "monster" | "item" | "barrel";
export type Attack = "hitscan" | "melee" | "none";
export type Pickup =
  | "shotgun"
  | "stim"
  | "medi"
  | "bonus"
  | "armor"
  | "green"
  | "shells"
  | "clip";

export interface Actor {
  kind: ActorKind;
  type: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  radius: number;
  height: number;
  health: number;
  speed: number;
  cooldown: number;
  sprite: string;
  color: [number, number, number];
  attack: Attack;
  pickup: Pickup | null;
  dead: boolean;
  sector: number;
}

export interface Player {
  x: number;
  y: number;
  z: number;
  angle: number;
  velX: number;
  velY: number;
  radius: number;
  health: number;
  armor: number;
  ammo: number;
  weapon: "pistol" | "shotgun";
  hasShotgun: boolean;
  sector: number;
  cooldown: number;
}

export interface Camera {
  x: number;
  y: number;
  angle: number;
  eyeZ: number;
  sector: number;
}

export interface MoveIntent {
  forward: number;
  strafe: number;
  turn: number;
  run: boolean;
}

export interface RayHit {
  t: number;
  u: number;
  line: Line;
}

export function normName(name: string): string {
  return name.replace(/\0/g, "").trim().toUpperCase();
}
