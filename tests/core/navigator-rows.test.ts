import {describe, it, expect} from 'vitest'
import {buildNavigatorRows} from '../../src/core/navigator-rows'
import {Group} from '../../src/shapes/Group'
import {Segment} from '../../src/shapes/Segment'

function seg(id: string) {
  return new Segment({x1: 0, y1: 0, x2: 1, y2: 1}, {id, layer: 'MAIN', tool: 'segment'})
}

describe('buildNavigatorRows', () => {
  it('liste plate : éléments de premier niveau en ordre inverse (plus récent en haut), depth 0', () => {
    const rows = buildNavigatorRows([seg('a'), seg('b')], new Set())
    expect(rows.map(r => r.shape.id)).toEqual(['b', 'a'])
    expect(rows.every(r => r.depth === 0 && !r.isGroup && r.parentId === null)).toBe(true)
  })

  it('groupe replié : une seule ligne, isGroup=true, childCount, enfants masqués', () => {
    const g = new Group([seg('c1'), seg('c2')], {id: 'group-1', layer: 'MAIN'})
    const rows = buildNavigatorRows([seg('a'), g], new Set())
    expect(rows.map(r => r.shape.id)).toEqual(['group-1', 'a'])
    const gRow = rows.find(r => r.shape.id === 'group-1')!
    expect(gRow.isGroup).toBe(true)
    expect(gRow.childCount).toBe(2)
  })

  it('groupe déplié : enfants insérés sous le groupe, depth 1, parentId = id du groupe, ordre inverse', () => {
    const g = new Group([seg('c1'), seg('c2')], {id: 'group-1', layer: 'MAIN'})
    const rows = buildNavigatorRows([g], new Set(['group-1']))
    expect(rows.map(r => r.shape.id)).toEqual(['group-1', 'c2', 'c1'])
    const children = rows.filter(r => r.depth === 1)
    expect(children.every(r => r.parentId === 'group-1' && !r.isGroup)).toBe(true)
  })

  it('un id déplié qui n\'est pas un groupe est ignoré', () => {
    const rows = buildNavigatorRows([seg('a')], new Set(['a']))
    expect(rows.map(r => r.shape.id)).toEqual(['a'])
    expect(rows[0].depth).toBe(0)
  })
})
