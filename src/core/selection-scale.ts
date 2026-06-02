import type {Bounds, Point} from '../shapes/GeometryTypes'

/** Coin de poignée de redimensionnement (top/bottom + left/right). */
export type ResizeHandle = 'tl' | 'tr' | 'bl' | 'br'

/** Mode de pivot du redimensionnement : ancré au coin opposé, ou centré sur la bbox. */
export type PivotMode = 'corner' | 'center'

/** Coins (coords monde) de la bbox étendue de `pad` (là où sont dessinées et testées les poignées). */
export function handleCorners(bounds: Bounds, pad: number): Record<ResizeHandle, Point> {
    return {
        tl: {x: bounds.minX - pad, y: bounds.minY - pad},
        tr: {x: bounds.maxX + pad, y: bounds.minY - pad},
        bl: {x: bounds.minX - pad, y: bounds.maxY + pad},
        br: {x: bounds.maxX + pad, y: bounds.maxY + pad},
    }
}

const OPPOSITE: Record<ResizeHandle, ResizeHandle> = {tl: 'br', tr: 'bl', bl: 'tr', br: 'tl'}

/**
 * Pivot d'un redimensionnement uniforme :
 * - mode 'corner' : coin diagonalement opposé à la poignée saisie ;
 * - mode 'center' : centre de la bbox.
 */
export function resolvePivot(bounds: Bounds, handle: ResizeHandle, mode: PivotMode, pad: number): Point {
    if (mode === 'center') {
        return {x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2}
    }
    return handleCorners(bounds, pad)[OPPOSITE[handle]]
}

/**
 * Facteur d'échelle uniforme = dist(pivot, souris) / dist(pivot, coin saisi).
 * Clampé à `minFactor` pour éviter l'effondrement / l'inversion. Renvoie 1 si la
 * référence (pivot↔coin) est nulle (cas dégénéré impossible quand pivot ≠ coin).
 */
export function scaleFactorFrom(pivot: Point, startCorner: Point, mouse: Point, minFactor = 0.05): number {
    const refDist = Math.hypot(startCorner.x - pivot.x, startCorner.y - pivot.y)
    if (refDist < 1e-6) return 1
    const curDist = Math.hypot(mouse.x - pivot.x, mouse.y - pivot.y)
    return Math.max(minFactor, curDist / refDist)
}
