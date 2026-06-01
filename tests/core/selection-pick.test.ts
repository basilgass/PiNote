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
