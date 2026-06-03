import {describe, it, expect} from 'vitest'
import {SHAPE_TOOLS, isShapeTool, dockToolsFor} from '../../src/core/dock-tools'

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
