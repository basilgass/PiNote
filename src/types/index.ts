export interface StrokePoint {
    x: number
    y: number
    t: number
    pressure: number
}

export type GeomType =
    | 'line'        // droite infinie passant par deux points
    | 'segment'     // segment borné entre deux points
    | 'rectangle'
    | 'circle'
    | 'polygon'
    | 'arc'

export type ArrowStyle = 'filled' | 'open'
export type LineStyle = 'solid' | 'dashed' | 'dotted'

/** Format de page (guide de mise en page). `none` = pas de cadre. */
export type PageFormat = 'none' | 'a4-portrait' | 'a4-landscape'

export type ToolType =
    | 'pen'
    | 'eraser'
    | 'highlighter'
    | 'move'
    | 'select'
    | 'vector'
    | 'text'
    | 'graph'
    | GeomType


export interface ToolMode {
    id: string
    icon: string
}

export interface ToolConfig {
    tool: ToolType
    color: string
    width: number
    layer: LayerName | null
    bezier: boolean
    toolModes: Partial<Record<ToolType, string>>
}

interface ToolState {
    color: string
    width: number
}

export type ToolMemory = Record<ToolType, ToolState>

export type LayerName = 'BACKGROUND' | 'REFERENCE' | 'OVERLAY' | 'MAIN' | 'LAYER'

export interface LayerInfo {
    name: string
    visible: boolean
    opacity: number
}

export type BackgroundMode = 'grid' | 'ruled' | 'hex' | 'none'

export interface BackgroundState {
    mode: BackgroundMode
    grid?: GridOptions
    ruled?: RuledOptions
    hex?: HexOptions
}

export interface GridOptions {
    size: number        // taille cellule en px
    color?: string
    lineWidth?: number
    majorEvery?: number // ex: 5 → ligne plus épaisse toutes les 5 cases
    majorColor?: string
    majorWidth?: number
}

export interface RuledOptions {
    spacing: number
    color?: string
    lineWidth?: number
    marginTop?: number
}

export interface HexOptions {
    size: number                        // longueur d'un côté en px
    orientation?: 'pointy' | 'flat'    // sommet en haut (pointy) ou arête horizontale (flat)
    color?: string
    lineWidth?: number
}
