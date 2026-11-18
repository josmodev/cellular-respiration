// Kameramatematikk for tastaturstyring av 3D-visningen: drei rundt molekylet og zoom.
// Rene funksjoner på [x, y, z], uten avhengighet til Mol*, så de kan testes.

export type Vec3 = readonly [number, number, number]

export interface CameraPose {
  /** Der kameraet står. */
  position: Vec3
  /** Punktet kameraet ser på (molekylets midte). */
  target: Vec3
  /** Hva som er opp i bildet. */
  up: Vec3
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2])

function normalize(a: Vec3): Vec3 {
  const l = length(a)
  return l === 0 ? a : scale(a, 1 / l)
}

/** Dreier `v` vinkelen `angle` (radianer) rundt enhetsvektoren `axis` (Rodrigues' formel). */
function rotate(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return add(add(scale(v, cos), scale(cross(axis, v), sin)), scale(axis, dot(axis, v) * (1 - cos)))
}

/**
 * Flytter kameraet på en kule rundt målet. `yaw` dreier rundt opp-aksen (molekylet ser ut
 * til å snu seg sidelengs), `pitch` vipper over toppen. Avstanden til målet er uendret.
 * Vinkler i radianer.
 */
export function orbit(pose: CameraPose, yaw: number, pitch: number): CameraPose {
  const up = normalize(pose.up)
  let offset = sub(pose.position, pose.target)
  if (length(offset) === 0) return pose

  offset = rotate(offset, up, yaw)
  // Høyre i bildet. Står kameraet rett over eller under målet, finnes ingen entydig
  // høyreakse, og vippingen hoppes over.
  const right = normalize(cross(up, offset))
  if (length(right) === 0) return { ...pose, position: add(pose.target, offset) }

  return {
    target: pose.target,
    position: add(pose.target, rotate(offset, right, pitch)),
    up: normalize(rotate(up, right, pitch)),
  }
}

/**
 * Flytter kameraet mot eller fra målet. `factor` under 1 zoomer inn, over 1 zoomer ut.
 * Kameraet går aldri helt inn i målet.
 */
export function dolly(pose: CameraPose, factor: number): CameraPose {
  const offset = sub(pose.position, pose.target)
  if (length(offset) === 0 || !(factor > 0)) return pose
  return { ...pose, position: add(pose.target, scale(offset, factor)) }
}

/** Avstanden fra kameraet til målet. */
export function distance(pose: CameraPose): number {
  return length(sub(pose.position, pose.target))
}

/** Ett tastetrykk dreier 15 grader. */
export const KEY_ROTATE_STEP = Math.PI / 12
/** Ett tastetrykk zoomer 20 %. */
export const KEY_ZOOM_STEP = 0.8

export type CameraKeyAction =
  | { kind: 'orbit'; yaw: number; pitch: number }
  | { kind: 'dolly'; factor: number }
  | { kind: 'reset' }

/** Hva en tast gjør i 3D-visningen, eller null når tasten ikke er vår. */
export function cameraKeyAction(key: string): CameraKeyAction | null {
  switch (key) {
    case 'ArrowLeft':
      return { kind: 'orbit', yaw: -KEY_ROTATE_STEP, pitch: 0 }
    case 'ArrowRight':
      return { kind: 'orbit', yaw: KEY_ROTATE_STEP, pitch: 0 }
    case 'ArrowUp':
      return { kind: 'orbit', yaw: 0, pitch: -KEY_ROTATE_STEP }
    case 'ArrowDown':
      return { kind: 'orbit', yaw: 0, pitch: KEY_ROTATE_STEP }
    case '+':
    case '=':
      return { kind: 'dolly', factor: KEY_ZOOM_STEP }
    case '-':
    case '_':
      return { kind: 'dolly', factor: 1 / KEY_ZOOM_STEP }
    case '0':
    case 'Home':
      return { kind: 'reset' }
    default:
      return null
  }
}
