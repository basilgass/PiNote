import {describe, it, expect} from 'vitest'
import {Segment} from '../../src/shapes/Segment'
import {Stroke} from '../../src/shapes/Stroke'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const rect: Bounds = {minX: 0, minY: 0, maxX: 10, maxY: 10}

describe('Segment.intersectsRect (défaut)', () => {
  it('vrai quand le segment traverse le rect', () => {
    const s = new Segment({x1: -5, y1: 5, x2: 50, y2: 5})
    expect(s.intersectsRect(rect)).toBe(true)
  })
  it('faux quand le segment est à côté', () => {
    const s = new Segment({x1: 20, y1: 0, x2: 20, y2: 10})
    expect(s.intersectsRect(rect)).toBe(false)
  })
})

describe('Stroke.intersectsRect', () => {
  it('vrai dès qu\'un point du tracé est dans le rect', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: -50, y: -50, t: 0, pressure: 0},
      {x: 5, y: 5, t: 1, pressure: 0},
    ]})
    expect(s.intersectsRect(rect)).toBe(true)
  })
  it('faux quand tout le tracé est en dehors', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: 50, y: 50, t: 0, pressure: 0},
      {x: 60, y: 60, t: 1, pressure: 0},
    ]})
    expect(s.intersectsRect(rect)).toBe(false)
  })
})
