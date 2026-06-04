import type {Bounds, Point} from '../shapes/GeometryTypes'

/** Tourne `p` de `angle` radians autour de `pivot`. Fonction pure. */
export function rotatePoint(p: Point, angle: number, pivot: Point): Point {
  const dx = p.x - pivot.x, dy = p.y - pivot.y
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  }
}

/** AABB d'une boîte (x,y,w,h) tournée de `angle` autour de son coin (x,y). */
export function rotatedRectAABB(x: number, y: number, w: number, h: number, angle: number): Bounds {
  const pivot = {x, y}
  const corners = [
    {x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h},
  ].map(c => rotatePoint(c, angle, pivot))
  return {
    minX: Math.min(...corners.map(c => c.x)),
    minY: Math.min(...corners.map(c => c.y)),
    maxX: Math.max(...corners.map(c => c.x)),
    maxY: Math.max(...corners.map(c => c.y)),
  }
}