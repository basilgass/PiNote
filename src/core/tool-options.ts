import type {ArrowStyle, LineStyle, ToolType} from '../types'

/** Options de tracé mémorisées par outil, appliquées aux nouveaux tracés. */
export interface ToolOptions {
  lineStyle: LineStyle
  arrowStart: boolean
  arrowEnd: boolean
  arrowStyle: ArrowStyle
  bezier: boolean
  fill: boolean
  fillOpacity: number
  sector: boolean
}

/** Défauts par outil. Neutres, sauf le vecteur (flèche à l'arrivée). */
export function defaultToolOptions(tool: ToolType): ToolOptions {
  return {
    lineStyle: 'solid',
    arrowStart: false,
    arrowEnd: tool === 'vector',
    arrowStyle: 'filled',
    bezier: true,
    fill: false,
    fillOpacity: 0.3,
    sector: false,
  }
}

/** Sections d'options à afficher pour un outil. */
export interface ToolOptionFlags {
  lineStyle: boolean
  arrows: boolean
  bezier: boolean
  fill: boolean
  sector: boolean
}

const FLAGS: Partial<Record<ToolType, Partial<ToolOptionFlags>>> = {
  pen:       {bezier: true},
  line:      {lineStyle: true},
  segment:   {lineStyle: true, arrows: true},
  vector:    {lineStyle: true, arrows: true},
  circle:    {fill: true},
  rectangle: {fill: true},
  polygon:   {fill: true},
  arc:       {arrows: true, fill: true, sector: true},
}

/** Quelles sections d'options afficher pour cet outil. */
export function toolOptionFlags(tool: ToolType): ToolOptionFlags {
  const f = FLAGS[tool] ?? {}
  return {
    lineStyle: !!f.lineStyle,
    arrows: !!f.arrows,
    bezier: !!f.bezier,
    fill: !!f.fill,
    sector: !!f.sector,
  }
}

/** Vrai si l'outil a au moins une option (en plus de épaisseur / calque). */
export function hasToolOptions(tool: ToolType): boolean {
  const f = toolOptionFlags(tool)
  return f.lineStyle || f.arrows || f.bezier || f.fill || f.sector
}
