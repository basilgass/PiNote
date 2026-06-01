import type {Adaptable} from '../shapes/Adaptable'
import type {Bounds} from '../shapes/GeometryTypes'

/**
 * IDs des shapes (de premier niveau, non masquées) dont la géométrie touche le
 * rectangle — intersection, pas inclusion (cf. `Adaptable.intersectsRect`).
 * Utilisé par le marquee de l'outil « select ».
 */
export function pickShapesInRect(shapes: readonly Adaptable[], rect: Bounds): string[] {
    const ids: string[] = []
    for (const s of shapes) {
        if (s.hidden) continue
        if (s.intersectsRect(rect)) ids.push(s.id)
    }
    return ids
}

/**
 * Union des bounding boxes des shapes dont l'id figure dans `ids`.
 * Retourne null si aucune shape correspondante n'a de bounds. Pur (pas de DOM).
 */
export function unionBounds(shapes: readonly Adaptable[], ids: Iterable<string>): Bounds | null {
    const idSet = ids instanceof Set ? ids : new Set(ids)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const s of shapes) {
        if (!idSet.has(s.id)) continue
        const b = s.getBounds()
        if (!b) continue
        if (b.minX < minX) minX = b.minX
        if (b.minY < minY) minY = b.minY
        if (b.maxX > maxX) maxX = b.maxX
        if (b.maxY > maxY) maxY = b.maxY
    }
    if (!isFinite(minX)) return null
    return {minX, minY, maxX, maxY}
}
