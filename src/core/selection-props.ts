import type {Adaptable, ShapeOptions} from '../shapes/Adaptable'
import {Group} from '../shapes/Group'

/** Champs éditables lus/écrits en lot (sous-ensemble de ShapeOptions + extras). */
export interface EditableProps {
  color?: string
  width?: number
  lineStyle?: ShapeOptions['lineStyle']
  arrowStart?: boolean
  arrowEnd?: boolean
  arrowStyle?: ShapeOptions['arrowStyle']
  fill?: boolean
  fillOpacity?: number
  sector?: boolean
  bezier?: boolean
}

const KEYS: (keyof EditableProps)[] = [
  'color', 'width', 'lineStyle', 'arrowStart', 'arrowEnd', 'arrowStyle',
  'fill', 'fillOpacity', 'sector', 'bezier',
]

/** Aplatit une sélection en feuilles dessinables (récursif dans les Group). */
export function collectLeaves(shapes: Adaptable[], ids: Iterable<string>): Adaptable[] {
  const byId = new Map(shapes.map(s => [s.id, s]))
  const out: Adaptable[] = []
  const visit = (s: Adaptable) => {
    if (s instanceof Group) s.children.forEach(visit)
    else out.push(s)
  }
  for (const id of ids) {
    const s = byId.get(id)
    if (s) visit(s)
  }
  return out
}

/**
 * Valeur partagée par champ sur un lot de feuilles : la valeur si toutes
 * identiques (et définie), sinon le champ est omis (indéterminé).
 */
export function commonProps(leaves: Adaptable[]): EditableProps {
  const out: EditableProps = {}
  if (leaves.length === 0) return out
  for (const k of KEYS) {
    const first = (leaves[0] as any)[k]
    if (first === undefined) continue
    if (leaves.every(s => (s as any)[k] === first)) (out as any)[k] = first
  }
  return out
}
