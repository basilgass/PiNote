import type {Bounds} from './GeometryTypes'

/** Le point (x, y) est-il dans le rectangle axis-aligned (bords inclus) ? */
export function pointInRect(x: number, y: number, r: Bounds): boolean {
    return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY
}

/** Orientation signée du triplet (a, b, c). > 0 : c à gauche de a→b. */
function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
    return (by - ay) * (cx - bx) - (bx - ax) * (cy - by)
}

/** Les segments [p1,p2] et [p3,p4] se croisent-ils (cas propre, sans gestion colinéaire) ? */
function segSeg(
    p1x: number, p1y: number, p2x: number, p2y: number,
    p3x: number, p3y: number, p4x: number, p4y: number
): boolean {
    const d1 = orient(p3x, p3y, p4x, p4y, p1x, p1y)
    const d2 = orient(p3x, p3y, p4x, p4y, p2x, p2y)
    const d3 = orient(p1x, p1y, p2x, p2y, p3x, p3y)
    const d4 = orient(p1x, p1y, p2x, p2y, p4x, p4y)
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
           ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

/**
 * Le segment [a, b] touche-t-il le rectangle axis-aligned ?
 * Vrai si une extrémité est dedans, ou si le segment croise l'une des 4 arêtes.
 */
export function segmentIntersectsRect(
    ax: number, ay: number, bx: number, by: number, r: Bounds
): boolean {
    if (pointInRect(ax, ay, r) || pointInRect(bx, by, r)) return true
    const {minX, minY, maxX, maxY} = r
    return (
        segSeg(ax, ay, bx, by, minX, minY, maxX, minY) ||
        segSeg(ax, ay, bx, by, maxX, minY, maxX, maxY) ||
        segSeg(ax, ay, bx, by, maxX, maxY, minX, maxY) ||
        segSeg(ax, ay, bx, by, minX, maxY, minX, minY)
    )
}

/** Le disque (centre, rayon) recouvre-t-il le rectangle (point le plus proche ≤ rayon) ? */
export function circleIntersectsRect(cx: number, cy: number, radius: number, r: Bounds): boolean {
    const nearestX = Math.max(r.minX, Math.min(cx, r.maxX))
    const nearestY = Math.max(r.minY, Math.min(cy, r.maxY))
    const dx = cx - nearestX, dy = cy - nearestY
    return dx * dx + dy * dy <= radius * radius
}