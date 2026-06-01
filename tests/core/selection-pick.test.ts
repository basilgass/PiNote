import {describe, it, expect} from 'vitest'
import {pickShapesInRect} from '../../src/core/selection-pick'
import {Segment} from '../../src/shapes/Segment'
import {Circle} from '../../src/shapes/Circle'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const rect: Bounds = {minX: 0, minY: 0, maxX: 10, maxY: 10}

describe('pickShapesInRect', () => {
  it('retourne les ids des shapes qui touchent le rect', () => {
    const inside = new Segment({x1: -5, y1: 5, x2: 50, y2: 5}, {id: 'seg-in'})
    const outside = new Segment({x1: 20, y1: 0, x2: 20, y2: 10}, {id: 'seg-out'})
    expect(pickShapesInRect([inside, outside], rect)).toEqual(['seg-in'])
  })

  it('mélange shapes paramétriques (Circle inclus si le disque recouvre le rect)', () => {
    const c = new Circle({cx: 5, cy: 5, radius: 2}, {id: 'circ'})
    const seg = new Segment({x1: -5, y1: 5, x2: 50, y2: 5}, {id: 'seg'})
    expect(pickShapesInRect([c, seg], rect).sort()).toEqual(['circ', 'seg'])
  })

  it('ignore les shapes masquées (hidden)', () => {
    const s = new Segment({x1: -5, y1: 5, x2: 50, y2: 5}, {id: 'seg', hidden: true})
    expect(pickShapesInRect([s], rect)).toEqual([])
  })

  it('retourne un tableau vide si rien ne touche', () => {
    const s = new Segment({x1: 20, y1: 0, x2: 20, y2: 10}, {id: 'seg'})
    expect(pickShapesInRect([s], rect)).toEqual([])
  })
})

import {unionBounds} from '../../src/core/selection-pick'

describe('unionBounds', () => {
  it('retourne l\'union des bounds des shapes sélectionnées (ids fournis)', () => {
    const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a'})
    const b = new Segment({x1: 0, y1: 20, x2: 30, y2: 20}, {id: 'b'})
    const c = new Segment({x1: 100, y1: 100, x2: 200, y2: 200}, {id: 'c'})
    const u = unionBounds([a, b, c], ['a', 'b'])!
    const ba = a.getBounds()!, bb = b.getBounds()!
    expect(u.minX).toBeCloseTo(Math.min(ba.minX, bb.minX))
    expect(u.minY).toBeCloseTo(Math.min(ba.minY, bb.minY))
    expect(u.maxX).toBeCloseTo(Math.max(ba.maxX, bb.maxX))
    expect(u.maxY).toBeCloseTo(Math.max(ba.maxY, bb.maxY))
  })

  it('accepte un Set d\'ids', () => {
    const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a'})
    expect(unionBounds([a], new Set(['a']))).not.toBeNull()
  })

  it('retourne null si aucun id ne correspond', () => {
    const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a'})
    expect(unionBounds([a], ['x'])).toBeNull()
  })
})
