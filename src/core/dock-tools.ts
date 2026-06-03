import type {ToolType} from '../types'

/** Catégorie d'outils du dock : commute le jeu d'outils de dessin. */
export type DockCategory = 'drawing' | 'widgets'

/**
 * Outils géométriques, regroupés derrière le bouton « formes scindé » du dock.
 * Ordre = ordre d'affichage dans le sélecteur (▾).
 */
export const SHAPE_TOOLS: ToolType[] = ['line', 'segment', 'vector', 'circle', 'rectangle', 'polygon', 'arc']

/** Vrai si l'outil est une forme géométrique (représentée par le bouton scindé). */
export function isShapeTool(tool: ToolType): boolean {
  return SHAPE_TOOLS.includes(tool)
}

/** Jeu d'outils d'une catégorie. `main` exclut les formes (portées par le bouton scindé). */
export interface DockTools {
  meta: ToolType[]
  main: ToolType[]
}

/**
 * Outils visibles dans le dock pour une catégorie.
 * - meta : outils transverses (sélection, déplacer, gomme) présents dans les deux catégories.
 * - main : outils principaux de la catégorie, hors formes.
 */
export function dockToolsFor(category: DockCategory): DockTools {
  if (category === 'widgets') {
    return {meta: ['select', 'move'], main: ['text', 'graph']}
  }
  return {meta: ['select', 'move', 'eraser'], main: ['pen', 'highlighter']}
}

/** Outils sans réglages d'épaisseur/calque : le re-tap n'ouvre pas le panneau. */
const NO_SETTINGS_TOOLS: ToolType[] = ['select', 'move']

/** Vrai si l'outil possède des réglages (épaisseur / calque) à exposer au re-tap. */
export function toolHasSettings(tool: ToolType): boolean {
  return !NO_SETTINGS_TOOLS.includes(tool)
}
