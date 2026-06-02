import type {Adaptable} from '../shapes/Adaptable'
import {Group} from '../shapes/Group'

/** Une ligne de l'arbre de navigation (modèle aplati avec profondeur). */
export interface NavigatorRow {
    shape: Adaptable
    /** 0 = premier niveau, 1 = enfant de groupe. */
    depth: number
    /** La shape est-elle un groupe (dépliable) ? */
    isGroup: boolean
    /** Nombre d'enfants si groupe, sinon 0. */
    childCount: number
    /** Id du groupe parent si depth > 0, sinon null. */
    parentId: string | null
}

/**
 * Aplatit la liste des éléments de premier niveau en lignes d'arbre.
 * Ordre d'affichage : du plus récent au plus ancien (inverse de `_shapes`),
 * cohérent avec l'ancien panneau Historique. Les groupes présents dans
 * `expanded` insèrent leurs enfants (eux aussi en ordre inverse) à `depth + 1`.
 */
export function buildNavigatorRows(shapes: readonly Adaptable[], expanded: ReadonlySet<string>): NavigatorRow[] {
    const out: NavigatorRow[] = []
    for (const shape of [...shapes].reverse()) {
        const group = shape instanceof Group ? shape : null
        out.push({
            shape,
            depth: 0,
            isGroup: group !== null,
            childCount: group ? group.children.length : 0,
            parentId: null,
        })
        if (group && expanded.has(shape.id)) {
            for (const child of [...group.children].reverse()) {
                out.push({shape: child, depth: 1, isGroup: false, childCount: 0, parentId: shape.id})
            }
        }
    }
    return out
}
