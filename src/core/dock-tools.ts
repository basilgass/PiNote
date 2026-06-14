import type {ToolType} from '../types'

/**
 * Outils géométriques, regroupés derrière le bouton « formes scindé » du dock.
 * Ordre = ordre d'affichage dans le sélecteur (▾).
 */
export const SHAPE_TOOLS: ToolType[] = ['line', 'segment', 'vector', 'circle', 'rectangle', 'polygon', 'arc']

/** Vrai si l'outil est une forme géométrique (représentée par le bouton scindé). */
export function isShapeTool(tool: ToolType): boolean {
  return SHAPE_TOOLS.includes(tool)
}

/** Outils transverses, toujours à plat dans le dock. */
export const META_TOOLS: ToolType[] = ['select', 'move', 'eraser']

/** Stylos (groupe repliable « stylo+ »). */
export const PEN_TOOLS: ToolType[] = ['pen', 'highlighter']

/** Widgets (tiroir dédié, extensible). */
export const WIDGET_TOOLS: ToolType[] = ['text', 'graph']

/** Vrai si l'outil est un stylo (groupe repliable « stylo+ »). */
export function isPenTool(tool: ToolType): boolean {
  return PEN_TOOLS.includes(tool)
}

/**
 * Mode suivant dans le cycle (re-tap d'un outil multi-mode actif).
 * Liste vide → renvoie le mode courant inchangé.
 */
export function nextModeId(modeIds: string[], current: string): string {
  if (modeIds.length === 0) return current
  const i = modeIds.indexOf(current)
  return modeIds[(i + 1) % modeIds.length]
}

/** Outils qui ont une place fixe dans la rangée principale (exclus du slot « dernier outil »). */
export function isMainRowTool(tool: ToolType): boolean {
  return META_TOOLS.includes(tool) || PEN_TOOLS.includes(tool) || tool === 'segment'
}

/**
 * Ordre de chute des éléments de la rangée principale quand la place manque (repli stratégie A).
 * Identifiants de slots (pas tous des ToolType : `zoom`/`redo` sont des contrôles).
 */
export const OVERFLOW_ORDER: string[] = ['lastUsed', 'zoom', 'redo', 'move', 'highlighter', 'eraser']

/**
 * État de repli de la rangée principale pour un niveau donné.
 * - niveau 0 : tout inline.
 * - niveau 1 : le bouton WIDTH passe en mode compact (1 bouton au lieu de 3 préréglages).
 * - niveau ≥ 2 : déborde `OVERFLOW_ORDER[0 .. niveau-2]` dans le popover « outils ».
 */
export function dockCollapse(level: number): {widthCompact: boolean; overflowed: string[]} {
  const widthCompact = level >= 1
  const k = Math.max(0, level - 1)
  return {widthCompact, overflowed: OVERFLOW_ORDER.slice(0, k)}
}

/** Outils sans réglages d'épaisseur/calque : le re-tap n'ouvre pas le panneau. */
const NO_SETTINGS_TOOLS: ToolType[] = ['select', 'move']

/** Vrai si l'outil possède des réglages (épaisseur / calque) à exposer au re-tap. */
export function toolHasSettings(tool: ToolType): boolean {
  return !NO_SETTINGS_TOOLS.includes(tool)
}
