import type {Bounds, Point} from '../shapes/GeometryTypes'
import {rotatePoint} from './selection-rotate'

/** Boîte de sélection orientée : centre monde, demi-extents locaux, angle (radians). */
export interface SelectionBox {
  cx: number
  cy: number
  hw: number
  hh: number
  angle: number
}

export type BoxHandle = 'tl' | 'tr' | 'bl' | 'br'

/** Signe local de chaque coin sur les axes X/Y locaux. */
const LOCAL: Record<BoxHandle, {sx: number; sy: number}> = {
  tl: {sx: -1, sy: -1},
  tr: {sx: 1, sy: -1},
  bl: {sx: -1, sy: 1},
  br: {sx: 1, sy: 1},
}

const OPPOSITE: Record<BoxHandle, BoxHandle> = {tl: 'br', tr: 'bl', bl: 'tr', br: 'tl'}

const HANDLES: BoxHandle[] = ['tl', 'tr', 'bl', 'br']

/** AABB -> boîte à angle = 0. */
export function boxFromBounds(b: Bounds): SelectionBox {
  return {
    cx: (b.minX + b.maxX) / 2,
    cy: (b.minY + b.maxY) / 2,
    hw: (b.maxX - b.minX) / 2,
    hh: (b.maxY - b.minY) / 2,
    angle: 0,
  }
}

/** Les 4 coins en coords monde, étendus de `pad` le long des axes locaux puis tournés de `angle`. */
export function boxCorners(box: SelectionBox, pad: number): Record<BoxHandle, Point> {
  const center = {x: box.cx, y: box.cy}
  const ex = box.hw + pad
  const ey = box.hh + pad
  const out = {} as Record<BoxHandle, Point>
  for (const k of HANDLES) {
    const {sx, sy} = LOCAL[k]
    out[k] = rotatePoint({x: box.cx + sx * ex, y: box.cy + sy * ey}, box.angle, center)
  }
  return out
}

export function boxCenter(box: SelectionBox): Point {
  return {x: box.cx, y: box.cy}
}

/** Coin diagonalement opposé à `handle` (pivot du resize mode 'corner'). */
export function oppositeCorner(box: SelectionBox, handle: BoxHandle, pad: number): Point {
  return boxCorners(box, pad)[OPPOSITE[handle]]
}

/** AABB englobante des 4 coins (sans pad) : sert à la barre flottante et à la visibilité. */
export function boxAABB(box: SelectionBox): Bounds {
  const c = boxCorners(box, 0)
  const xs = [c.tl.x, c.tr.x, c.bl.x, c.br.x]
  const ys = [c.tl.y, c.tr.y, c.bl.y, c.br.y]
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  }
}

/** Coin sous `p` (distance <= `tol`), ou null. */
export function hitBoxCorner(box: SelectionBox, p: Point, pad: number, tol: number): BoxHandle | null {
  const corners = boxCorners(box, pad)
  for (const k of HANDLES) {
    const c = corners[k]
    if (Math.hypot(p.x - c.x, p.y - c.y) <= tol) return k
  }
  return null
}

export function translateBox(box: SelectionBox, dx: number, dy: number): SelectionBox {
  return {...box, cx: box.cx + dx, cy: box.cy + dy}
}

export function scaleBox(box: SelectionBox, factor: number, pivot: Point): SelectionBox {
  return {
    cx: pivot.x + (box.cx - pivot.x) * factor,
    cy: pivot.y + (box.cy - pivot.y) * factor,
    hw: box.hw * factor,
    hh: box.hh * factor,
    angle: box.angle,
  }
}

export function rotateBox(box: SelectionBox, angle: number, pivot: Point): SelectionBox {
  const c = rotatePoint({x: box.cx, y: box.cy}, angle, pivot)
  return {cx: c.x, cy: c.y, hw: box.hw, hh: box.hh, angle: box.angle + angle}
}
