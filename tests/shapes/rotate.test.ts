import {describe, it, expect} from 'vitest'
import {Line} from '../../src/shapes/Line'
import {Polygon} from '../../src/shapes/Polygon'
import {Segment} from '../../src/shapes/Segment'
import {Circle} from '../../src/shapes/Circle'
import {Arc} from '../../src/shapes/Arc'
import {Stroke} from '../../src/shapes/Stroke'

describe('Line.rotate (défaut point-based)', () => {
  it('tourne les extrémités de 90° autour de l\'origine', () => {
    const l = new Line({x1: 0, y1: 0, x2: 10, y2: 0})
    l.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(l.x1).toBeCloseTo(0)
    expect(l.y1).toBeCloseTo(0)
    expect(l.x2).toBeCloseTo(0)
    expect(l.y2).toBeCloseTo(10)
  })
})

describe('Polygon.rotate (défaut)', () => {
  it('tourne tous les sommets de 90° autour de l\'origine', () => {
    const p = new Polygon({points: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 0, y: 10}]})
    p.rotate(Math.PI / 2, {x: 0, y: 0})
    const b = p.getBounds()!
    expect(b.minX).toBeCloseTo(-10)
    expect(b.maxX).toBeCloseTo(0)
    expect(b.minY).toBeCloseTo(0)
    expect(b.maxY).toBeCloseTo(10)
  })
})

describe('Segment.rotate (défaut, modes 2pts + center-vertex)', () => {
  it('2pts : tourne les extrémités', () => {
    const s = new Segment({x1: 0, y1: 0, x2: 10, y2: 0})
    s.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(s.x2).toBeCloseTo(0)
    expect(s.y2).toBeCloseTo(10)
  })
})

describe('Circle.rotate (couvert par le défaut)', () => {
  it('tourne le centre, rayon inchangé', () => {
    const c = new Circle({cx: 10, cy: 0, radius: 5})
    c.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(c.cx).toBeCloseTo(0)
    expect(c.cy).toBeCloseTo(10)
    expect(c.radius).toBeCloseTo(5)
  })
})

describe('Arc.rotate (couvert par le défaut)', () => {
  it('tourne le centre et décale les angles, rayon inchangé', () => {
    const a = new Arc({cx: 0, cy: 0, radius: 10, startAngle: 0, endAngle: Math.PI / 2, sector: false})
    a.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(a.radius).toBeCloseTo(10)
    expect(a.startAngle).toBeCloseTo(Math.PI / 2)
    expect(a.endAngle).toBeCloseTo(Math.PI)
  })
})

describe('Stroke.rotate', () => {
  it('tourne les points de 90° et préserve t/pressure', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: 0, y: 0, t: 0, pressure: 0.5},
      {x: 10, y: 0, t: 1, pressure: 0.7},
    ]})
    s.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(s.points[1].x).toBeCloseTo(0)
    expect(s.points[1].y).toBeCloseTo(10)
    expect(s.points[1].pressure).toBeCloseTo(0.7)
  })
})