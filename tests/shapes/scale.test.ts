import {describe, it, expect} from 'vitest'
import {Segment} from '../../src/shapes/Segment'
import {Stroke} from '../../src/shapes/Stroke'
import {Circle} from '../../src/shapes/Circle'
import {Arc} from '../../src/shapes/Arc'
import {TextShape} from '../../src/shapes/TextShape'
import {GraphShape} from '../../src/shapes/GraphShape'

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

describe('Arc.scale (défaut point-based)', () => {
  it('met le rayon à l\'échelle et préserve les angles', () => {
    const a = new Arc({cx: 0, cy: 0, radius: 10, startAngle: 0, endAngle: Math.PI / 2, sector: false})
    a.scale(2, {x: 0, y: 0})
    expect(a.radius).toBeCloseTo(20)
    expect(a.startAngle).toBeCloseTo(0)
    expect(a.endAngle).toBeCloseTo(Math.PI / 2)
  })
})

describe('TextShape.scale', () => {
  it('met fontSize et la largeur de la box à l\'échelle', () => {
    // source vide : scheduleRender() court-circuite avant tout accès DOM (test pur, env node)
    const t = new TextShape({x: 0, y: 0, source: '', fontSize: 16, fontFamily: 'sans-serif', maxWidth: 100})
    t.scale(2, {x: 0, y: 0})
    expect(t.fontSize).toBeCloseTo(32)
    expect(t.maxWidth).toBeCloseTo(200)
    expect(t.x).toBeCloseTo(0)
  })
})

describe('GraphShape.scale (défaut point-based)', () => {
  it('met la box du graphe à l\'échelle (via getBounds)', () => {
    const g = new GraphShape({
      x: 0, y: 0, width: 100, height: 80,
      xMin: -5, xMax: 5, yMin: -5, yMax: 5,
      orthonormal: false, showGrid: true, labelMode: 'all', functions: [],
    })
    g.scale(2, {x: 0, y: 0})
    const b = g.getBounds()!
    expect(b.maxX - b.minX).toBeCloseTo(200)
    expect(b.maxY - b.minY).toBeCloseTo(160)
  })
})