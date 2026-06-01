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
