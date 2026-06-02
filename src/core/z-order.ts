/** Opération de z-order sur une sélection (ordre = ordre de dessin ; fin de tableau = premier plan). */
export type ZOrderOp = 'front' | 'forward' | 'backward' | 'back'

/**
 * Réordonne `ids` selon `op` en déplaçant les éléments de `selected`.
 * - front    : à la fin (premier plan), ordre relatif préservé
 * - back     : au début (arrière-plan), ordre relatif préservé
 * - forward  : le bloc sélectionné monte d'un cran vers la fin
 * - backward : le bloc sélectionné descend d'un cran vers le début
 */
export function reorder(ids: string[], selected: ReadonlySet<string>, op: ZOrderOp): string[] {
    if (op === 'front') {
        const sel = ids.filter(id => selected.has(id))
        const rest = ids.filter(id => !selected.has(id))
        return [...rest, ...sel]
    }
    if (op === 'back') {
        const sel = ids.filter(id => selected.has(id))
        const rest = ids.filter(id => !selected.has(id))
        return [...sel, ...rest]
    }
    const arr = [...ids]
    if (op === 'forward') {
        // Parcours du haut vers le bas : échange chaque sélectionné avec le suivant non sélectionné.
        for (let i = arr.length - 2; i >= 0; i--) {
            if (selected.has(arr[i]) && !selected.has(arr[i + 1])) {
                [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]
            }
        }
    } else { // backward
        for (let i = 1; i < arr.length; i++) {
            if (selected.has(arr[i]) && !selected.has(arr[i - 1])) {
                [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]
            }
        }
    }
    return arr
}

/**
 * Déplace `dragId` juste avant (ou après) `targetId` dans `ids`.
 * Renvoie un nouveau tableau ; inchangé si dragId === targetId ou ids absents.
 */
export function moveItem(ids: string[], dragId: string, targetId: string, placeBefore: boolean): string[] {
    if (dragId === targetId) return [...ids]
    const without = ids.filter(id => id !== dragId)
    const targetIdx = without.indexOf(targetId)
    if (targetIdx === -1 || !ids.includes(dragId)) return [...ids]
    const insertAt = placeBefore ? targetIdx : targetIdx + 1
    return [...without.slice(0, insertAt), dragId, ...without.slice(insertAt)]
}
