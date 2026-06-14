import type {ToolType} from '../types'

/**
 * Préréglages d'épaisseur (fin / normal / large) par outil.
 * Source unique partagée par le store (épaisseur par défaut) et `WidthSelector` (jauge).
 */
export function widthPresets(tool: ToolType): [number, number, number] {
  switch (tool) {
    case 'highlighter': return [16, 24, 32]
    case 'eraser':      return [20, 50, 100]
    case 'text':        return [16, 24, 32]
    default:            return [2, 4, 6]
  }
}

/** Épaisseur par défaut d'un outil = préréglage « normal » (cellule du milieu de la jauge). */
export function defaultToolWidth(tool: ToolType): number {
  return widthPresets(tool)[1]
}

/** Borne supérieure du slider d'épaisseur par outil. */
export function maxToolWidth(tool: ToolType): number {
  if (tool === 'eraser') return 120
  if (tool === 'text')   return 72
  return 30
}
