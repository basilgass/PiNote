import {describe, it, expect} from 'vitest'
import {Segment} from '../../src/shapes/Segment'
import {Stroke} from '../../src/shapes/Stroke'
import {Circle} from '../../src/shapes/Circle'

describe('Segment.scale (défaut point-based)', () => {
  it('met les extrémités et la largeur à l\'échelle autour du pivot', () => {
    const s = new Segment({x1: 0, y1: 0, x2: 10, y2: 0})
    s.width = 2
    s.scale(2, {x: 0, y: 0})
    expect(s.x1).toBeCloseTo(0)
    expect(s.x2).toBeCloseTo(20)
    expect(s.width).toBeCloseTo(4)
  })
  it('met à l\'échelle autour d\'un pivot non nul', () => {
    const s = new Segment({x1: 10, y1: 10, x2: 20, y2: 10})
    s.scale(0.5, {x: 10, y: 10})
    expect(s.x1).toBeCloseTo(10)
    expect(s.x2).toBeCloseTo(15)
  })
})

describe('Stroke.scale', () => {
  it('met les points et la largeur à l\'échelle', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: 0, y: 0, t: 0, pressure: 0},
      {x: 10, y: 0, t: 1, pressure: 0},
    ]})
    s.width = 3
    s.scale(2, {x: 0, y: 0})
    expect(s.points[1].x).toBeCloseTo(20)
    expect(s.width).toBeCloseTo(6)
  })
})

describe('Circle.scale (défaut point-based)', () => {
  it('met centre et rayon à l\'échelle', () => {
    const c = new Circle({cx: 10, cy: 0, radius: 5})
    c.scale(2, {x: 0, y: 0})
    expect(c.cx).toBeCloseTo(20)
    expect(c.radius).toBeCloseTo(10)
  })
})