// What an exercise's movement is made of (moves/*.ts), for the figure to do it.
import type { V } from './vec.ts'

/** 1: the figure's right, -1: its left. */
export type Side = 1 | -1
export const sides: Side[] = [-1, 1]

/** Something that may differ per side. */
export type PerSide<T> = T | ((s: Side) => T)

/** A frame of three directions at right angles. */
export type Axes = [V, V, V]

/** Where a foot is: its ankle, and from there the ball, the toes' tip and the heel; or, off the ground, how far it points. */
export type Foot = { ankle: V; ball: V; toe: V; heel: V } | { ankle: V; point: number; curl?: number }

export type Material = 'metal' | 'plate' | 'pad' | 'band' | 'cable' | 'wood' | 'wall' | 'stack' | 'color'

type Shape =
  /** A box: its half sizes along its axes (default x, y, z), its edges rounded by r. */
  | { kind: 'box'; c: V; half: V; axes: Axes; r: number }
  /** A round rod from a to b. */
  | { kind: 'rod'; a: V; b: V; r: number }
  /** A disc: half its thickness h along its axis; `dished` like a weight plate. */
  | { kind: 'disc'; c: V; axis: V; r: number; h: number; dished?: boolean }
  /** A round line through points: a cable, a rope, a handle's bend. `taut`: it can't change its length. */
  | { kind: 'line'; points: V[]; r: number; taut?: boolean }
  /** A flat elastic band through points: w half its width along `across`, h half its thickness; unstretched it is `slack` long. */
  | { kind: 'band'; points: V[]; w: number; h: number; across: V; slack: number }
  /** Something round about an axis: pairs of radius and height along it. */
  | { kind: 'turned'; c: V; axis: V; profile: [number, number][] }

/** A piece of equipment. Pieces of one `part` may overlap: they are one solid thing. */
export type Gear = Shape & {
  mat: Material
  part: string
  /** The body may touch it and sink in a little: a pad, a mat. */
  soft?: boolean
  /** kg the figure holds up, at the piece's middle: for the balance. */
  kg?: number
  /** Parts it runs in or is fixed to, which it may overlap (a cable and its pulley). */
  joins?: string[]
}

/** Closed round a bar or handle; flat (its wrist is what `hand` gives); or on the fingertips (`hand` gives those). */
export type Grip = 'bar' | 'flat' | 'tips'

export type Pose = {
  /** The middle between the hip joints. */
  pel: V
  /** The trunk's lean: 0 upright, 90 face down, -90 on the back. */
  p: number
  /** The whole body turned to its right about the vertical, and tipped to its right (90: lying on its right side). */
  turn?: number
  roll?: number
  /** The spine curled ahead (negative: arched) by so many degrees, from this height above the hips (default 0.04). */
  bend?: number
  from?: number
  /** The chest turned to its right against the hips, and bent sideways to its right. */
  twist?: number
  side?: number
  /** The head's lean as `p`; how far it looks to its right (default: with the chest) and tips to it; its nod (metres ahead). */
  head: number
  look?: number
  tilt?: number
  nod?: number
  /** Shoulder blades: degrees apart (+) or together (-), metres down (-: shrugged). */
  blade?: PerSide<number>
  drop?: PerSide<number>
  /** Breathed in: 0…1, the ribs and belly out by up to 1 cm (a hold's t). */
  breath?: number

  grip?: PerSide<Grip>
  /** Where the hand is (see Grip) and where the elbow points; or `arm`: the directions of upper arm and forearm. */
  hand?: (s: Side, k: Skeleton) => V
  elbow?: (s: Side, k: Skeleton) => V
  arm?: (s: Side, k: Skeleton) => [V, V]
  /** Which way the palm faces. */
  palm: (s: Side, k: Skeleton) => V
  /** Where the fist's or flat hand's knuckles point from the wrist (default: on in line with the forearm). */
  point?: (s: Side, k: Skeleton) => V | undefined
  /** The bar's direction in the hand (default: straight across the palm). */
  axis?: (s: Side, k: Skeleton) => V | undefined
  /** Half the bar's thickness (default 0.0145), or how far apart a pinch holds thumb and fingers. */
  rad?: PerSide<number>
  /** The bend of the finger joints from the palm on, their spread (1: natural), and the thumb under the palm (0…1). */
  fingers?: PerSide<[number, number, number]>
  splay?: PerSide<number>
  thumb?: PerSide<number>

  foot?: (s: Side, k: Skeleton) => Foot
  knee?: (s: Side, k: Skeleton) => V
  /** The directions of thigh and shin, instead of foot and knee; the foot points by `flex` (0: square to the shin, +: toes away). */
  leg?: (s: Side, k: Skeleton) => [V, V]
  flex?: PerSide<number>
  curl?: PerSide<number>

  gear: (k: Skeleton) => Gear[]
}

export type Bone = { o: V; X: V; Y: V; Z: V }
/** D the head; and per side S shoulder blade, P the shoulder without the blade's tilt, H upper arm, Q deltoid, F forearm, E elbow, W hand, T thigh, G hip, N knee, K shin, A foot. */
export type BoneName = 'D' | `${'S' | 'P' | 'H' | 'Q' | 'F' | 'E' | 'W' | 'T' | 'G' | 'N' | 'K' | 'A'}${Side}`

export type Skeleton = {
  o: Pose
  /** A point of the trunk: x ahead of the spine's line, y up from the hip joints, z to the right. */
  B: (x: number, y: number, z: number) => V
  spine: (y: number) => { y: number; c: V; u: V; f: V; r: V }
  samples: { y: number; c: V; u: V; f: V; r: V }[]
  /** A direction given in the body's own plane (x ahead, y up, z right, before turn and roll), in the room. */
  R: (v: V) => V
  F: Record<BoneName, Bone>
  neck: V
  /** The shoulder joint. */
  sh: (s: Side) => V
  /** What the hands hold (Grip), once they are worked out: for the gear. Left first. */
  hands: [V, V]
  hold: Record<Side, { c: V; axis: V; palm: V; point: V }>
  shoe: Record<Side, { ball: V; toe: V; heel: V }>
  /** How far a hand or foot misses its place because the limb is too short. */
  missed: { hand: number; foot: number }
  gear: Gear[]
}

export type Region =
  | 'head'
  | 'neck'
  | 'chest'
  | 'upper back'
  | 'belly'
  | 'low back'
  | 'hips'
  | 'flank'
  | `${'shoulder' | 'upper arm' | 'elbow' | 'forearm' | 'hand' | 'thigh' | 'knee' | 'shin' | 'heel' | 'ball' | 'toes'} ${'L' | 'R'}`

export type Move = {
  /**
   * rep: there and back, the way out slow (a squat goes down); lift: the way out is the work, and the way back slow;
   * hold: a position, breathing; loop: round and round, t = 1 is t = 0 again; path: a long way there and back.
   */
  kind: 'rep' | 'lift' | 'hold' | 'loop' | 'path'
  /** Seconds of one round (default: rep and lift 4, loop 2.4, path 16). */
  seconds?: number
  /** Seconds it rests at the turning point, where the how-to asks for a pause (default 0.25). */
  rest?: number
  /** Poses worked out along it, spread by how far the body goes (default 24; path 40); the drawing blends between them. */
  keys?: number
  /** Where it is looked at from: 90 from ahead of it, 0 from its right, 180 from its left, -90 from behind; and down. */
  yaw: number
  pitch?: number
  /** Only this much of the figure fills the picture, for a movement of the hands: its middle and how many metres across. */
  frame?: Frame
  /** The worked muscles show through what is in front of them: for one that lies deep, under the shoulder blade. */
  through?: boolean
  /** Muscles that show as worked and as helping: groups or names (muscles.ts). */
  main: string[]
  help: string[]
  /** Only this side's limbs show as worked. */
  one?: Side
  /** Only this side's obliques show as worked: the lower one in a side plank, the one away from a weight in one hand. */
  flank?: Side
  /** Groups worked on both sides all the same (the shoulders of a one-legged press). */
  both?: string[]
  /** What rests on what, all through or while t is in the range: checked (check.ts), so nothing hovers. */
  touch: { [region in Region]?: string | [string, number, number][] }
  /** Held or pulled by something, so its weight needn't be over its feet: say by what. */
  held?: string
  /**
   * It steps from one foot to the other between these t (a lunge, walking), or into or out of a handstand: its weight may
   * then be between what is on the floor and the feet, the one in the air too. Only while a foot is off the floor.
   */
  steps?: [number, number][]
  /**
   * It rolls over on its own swing between these t (off the back onto an elbow or the seat): its weight may then be up to
   * 10 cm beside what it lies on. Only for as long as the roll takes. Or it bends back from standing, and its hands are
   * about to catch it on the floor: only for that last bit.
   */
  swing?: [number, number][]
  /** It hangs from arms behind it: its weight stretches them farther back (80 degrees) than they go by themselves (62). */
  stretched?: boolean
  /** No floor in sight. */
  air?: boolean
  pose: (t: number) => Pose
}

export type Frame = { at: V; size: number }

/** An exercise's figure before its poses, as the worker sends it (poses.worker.ts) and the renderer takes it (render.ts). */
export type Figure = {
  /** Per point of the surface eight numbers (mesh.ts, infoSize), and the triangles' corners. */
  info: Float32Array
  corners: Uint32Array
  points: number
  /** Per point: 1 worked, 2 helping, 0 neither. */
  lamp: Uint8Array
  /** Points to fit the picture and the shadows round. */
  outline: V[]
  frame?: Frame
  through: boolean
  air: boolean
}
