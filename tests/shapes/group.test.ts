import {describe, it, expect} from 'vitest'
import {Group} from '../../src/shapes/Group'
import {Segment} from '../../src/shapes/Segment'
import type {Bounds} from '../../src/shapes/GeometryTypes'

function makeGroup() {
  const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a', layer: 'MAIN'})
  const b = new Segment({x1: 0, y1: 20, x2: 30, y2: 20}, {id: 'b', layer: 'MAIN'})
  return {a, b, g: new Group([a, b], {id: 'group-1', layer: 'MAIN'})}
}

describe('Group', () => {
  it('getBounds = union des bounds des enfants', () => {
    const {a, b, g} = makeGroup()
    const ba = a.getBounds()!, bb = b.getBounds()!
    const u = g.getBounds()!
    expect(u.minX).toBeCloseTo(Math.min(ba.minX, bb.minX))
    expect(u.minY).toBeCloseTo(Math.min(ba.minY, bb.minY))
    expect(u.maxX).toBeCloseTo(Math.max(ba.maxX, bb.maxX))
    expect(u.maxY).toBeCloseTo(Math.max(ba.maxY, bb.maxY))
  })

  it('translate propage aux enfants', () => {
    const {a, g} = makeGroup()
    g.translate(5, 7)
    expect(a.x1).toBeCloseTo(5)
    expect(a.y1).toBeCloseTo(7)
  })

  it('scale propage aux enfants (même pivot)', () => {
    const {a, g} = makeGroup()
    g.scale(2, {x: 0, y: 0})
    expect(a.x2).toBeCloseTo(20)
  })

  it('hitTest vrai si un enfant est touché, faux sinon', () => {
    const {g} = makeGroup()
    expect(g.hitTest(5, 0, 2)).toBe(true)
    expect(g.hitTest(500, 500, 2)).toBe(false)
  })

  it('intersectsRect vrai si un enfant intersecte', () => {
    const {g} = makeGroup()
    const rect: Bounds = {minX: -1, minY: -1, maxX: 1, maxY: 1}
    expect(g.intersectsRect(rect)).toBe(true)
    expect(g.intersectsRect({minX: 100, minY: 100, maxX: 110, maxY: 110})).toBe(false)
  })

  it('getSegments concatène ceux des enfants', () => {
    const {a, b, g} = makeGroup()
    expect(g.getSegments().length).toBe(a.getSegments().length + b.getSegments().length)
  })

  it('toJSON : type group + options.id + enfants sérialisés', () => {
    const {g} = makeGroup()
    const json = g.toJSON()
    expect(json.type).toBe('group')
    expect(json.options.id).toBe('group-1')
    expect(json.children.length).toBe(2)
  })
})
