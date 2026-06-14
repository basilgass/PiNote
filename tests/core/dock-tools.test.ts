import {describe, it, expect} from 'vitest'
import {
  SHAPE_TOOLS, isShapeTool, dockToolsFor, toolHasSettings,
  META_TOOLS, PEN_TOOLS, WIDGET_TOOLS, isPenTool, nextModeId,
} from '../../src/core/dock-tools'

describe('dock-tools', () => {
  it('SHAPE_TOOLS liste les 7 formes dans l\'ordre du sélecteur', () => {
    expect(SHAPE_TOOLS).toEqual(['line', 'segment', 'vector', 'circle', 'rectangle', 'polygon', 'arc'])
  })

  it('isShapeTool : vrai pour une forme, faux pour pen/select/text', () => {
    expect(isShapeTool('circle')).toBe(true)
    expect(isShapeTool('vector')).toBe(true)
    expect(isShapeTool('pen')).toBe(false)
    expect(isShapeTool('select')).toBe(false)
    expect(isShapeTool('text')).toBe(false)
  })

  it('dockToolsFor(drawing) : méta = select/move/eraser, main = pen/highlighter (sans formes)', () => {
    const {meta, main} = dockToolsFor('drawing')
    expect(meta).toEqual(['select', 'move', 'eraser'])
    expect(main).toEqual(['pen', 'highlighter'])
    expect(main.some(isShapeTool)).toBe(false)
  })

  it('dockToolsFor(widgets) : méta = select/move, main = text/graph', () => {
    const {meta, main} = dockToolsFor('widgets')
    expect(meta).toEqual(['select', 'move'])
    expect(main).toEqual(['text', 'graph'])
  })
})

describe('toolHasSettings', () => {
  it('vrai pour les outils ayant épaisseur/calque', () => {
    expect(toolHasSettings('pen')).toBe(true)
    expect(toolHasSettings('highlighter')).toBe(true)
    expect(toolHasSettings('eraser')).toBe(true)
    expect(toolHasSettings('line')).toBe(true)
    expect(toolHasSettings('text')).toBe(true)
  })

  it('faux pour les outils méta sans réglages (sélection, déplacer)', () => {
    expect(toolHasSettings('select')).toBe(false)
    expect(toolHasSettings('move')).toBe(false)
  })
})

describe('jeux d\'outils du dock', () => {
  it('META_TOOLS = select/move/eraser', () => {
    expect(META_TOOLS).toEqual(['select', 'move', 'eraser'])
  })
  it('PEN_TOOLS = pen/highlighter', () => {
    expect(PEN_TOOLS).toEqual(['pen', 'highlighter'])
  })
  it('WIDGET_TOOLS = text/graph', () => {
    expect(WIDGET_TOOLS).toEqual(['text', 'graph'])
  })
  it('isPenTool : vrai pour pen/highlighter, faux sinon', () => {
    expect(isPenTool('pen')).toBe(true)
    expect(isPenTool('highlighter')).toBe(true)
    expect(isPenTool('line')).toBe(false)
    expect(isPenTool('select')).toBe(false)
  })
})

describe('nextModeId', () => {
  it('cycle sur le mode suivant', () => {
    expect(nextModeId(['a', 'b', 'c'], 'a')).toBe('b')
    expect(nextModeId(['a', 'b', 'c'], 'b')).toBe('c')
  })
  it('revient au premier après le dernier', () => {
    expect(nextModeId(['a', 'b', 'c'], 'c')).toBe('a')
  })
  it('mode courant inconnu → premier mode', () => {
    // indexOf('z') = -1 → (-1 + 1) % 2 = 0 → premier mode
    expect(nextModeId(['a', 'b'], 'z')).toBe('a')
  })
  it('liste vide → renvoie le courant', () => {
    expect(nextModeId([], 'x')).toBe('x')
  })
})
