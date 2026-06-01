import {describe, it, expect} from 'vitest'
import {ShapeFactory} from '../../src/core/ShapeFactory'
import {Group} from '../../src/shapes/Group'
import {Segment} from '../../src/shapes/Segment'

describe('ShapeFactory — groupes', () => {
  it('generateGroupId renvoie des ids group-N incrémentaux', () => {
    const a = ShapeFactory.generateGroupId()
    const b = ShapeFactory.generateGroupId()
    expect(a).toMatch(/^group-\d+$/)
    expect(a).not.toBe(b)
  })

  it('round-trip toJSON/fromJSON reconstruit le groupe et ses enfants', () => {
    const s1 = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a', layer: 'MAIN', tool: 'segment'})
    const s2 = new Segment({x1: 0, y1: 5, x2: 10, y2: 5}, {id: 'b', layer: 'MAIN', tool: 'segment'})
    const g = new Group([s1, s2], {id: 'group-7', layer: 'MAIN'})

    const restored = ShapeFactory.fromJSON(JSON.parse(JSON.stringify(g.toJSON())))
    expect(restored).toBeInstanceOf(Group)
    const rg = restored as Group
    expect(rg.id).toBe('group-7')
    expect(rg.children.length).toBe(2)
    expect(rg.children[0]).toBeInstanceOf(Segment)
    expect(rg.children[0].id).toBe('a')
  })

  it('fromJSON régénère les ids absents (groupe + enfants) → pas de collision (duplication)', () => {
    const json = {
      type: 'group',
      options: {layer: 'MAIN'},                       // pas d'id
      children: [
        {config: {x1: 0, y1: 0, x2: 1, y2: 1}, options: {tool: 'segment', layer: 'MAIN'}},   // pas d'id
        {config: {x1: 2, y1: 2, x2: 3, y2: 3}, options: {tool: 'segment', layer: 'MAIN'}},   // pas d'id
      ],
    }
    const g = ShapeFactory.fromJSON(json) as Group
    expect(g).toBeInstanceOf(Group)
    expect(g.id).toMatch(/^group-\d+$/)              // id régénéré
    expect(g.children[0].id).toBeTruthy()
    expect(g.children[1].id).toBeTruthy()
    expect(g.children[0].id).not.toBe(g.children[1].id)
  })
})
