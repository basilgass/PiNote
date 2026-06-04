import {describe, it, expect} from 'vitest'
import {Line} from '../../src/shapes/Line'
import {Polygon} from '../../src/shapes/Polygon'
import {Segment} from '../../src/shapes/Segment'
import {Circle} from '../../src/shapes/Circle'
import {Arc} from '../../src/shapes/Arc'
import {Stroke} from '../../src/shapes/Stroke'
import {Rectangle} from '../../src/shapes/Rectangle'
import {Group} from '../../src/shapes/Group'
import {TextShape} from '../../src/shapes/TextShape'
import {GraphShape} from '../../src/shapes/GraphShape'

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

describe('Rectangle.rotate (override 2pts)', () => {
  it('reste un rectangle de mêmes dimensions après rotation de 90°', () => {
    // 2pts : arête horizontale longueur 10, hauteur w=6
    const r = new Rectangle({p1: {x: 0, y: 0}, p2: {x: 10, y: 0}, w: 6})
    const b0 = r.getBounds()!
    expect(b0.maxX - b0.minX).toBeCloseTo(10)
    expect(b0.maxY - b0.minY).toBeCloseTo(6)
    r.rotate(Math.PI / 2, {x: 0, y: 0})
    const b1 = r.getBounds()!
    // après 90° les dimensions de la bbox sont échangées (10 de haut, 6 de large)
    expect(b1.maxX - b1.minX).toBeCloseTo(6)
    expect(b1.maxY - b1.minY).toBeCloseTo(10)
  })

  it('scale APRÈS rotation ne ré-aplatit pas (le 2pts sync est court-circuité)', () => {
    const r = new Rectangle({p1: {x: 0, y: 0}, p2: {x: 10, y: 0}, w: 6})
    r.rotate(Math.PI / 4, {x: 0, y: 0})   // 45° : plus aucune arête alignée aux axes
    const before = r.getBounds()!
    r.scale(2, {x: 0, y: 0})
    const after = r.getBounds()!
    // la bbox (tournée) double dans les deux directions ; si le sync ré-aplatissait,
    // une des dimensions s'effondrerait.
    expect(after.maxX - after.minX).toBeCloseTo((before.maxX - before.minX) * 2)
    expect(after.maxY - after.minY).toBeCloseTo((before.maxY - before.minY) * 2)
  })
})

describe('Group.rotate', () => {
  it('propage la rotation aux enfants avec le même pivot', () => {
    const a = new Line({x1: 0, y1: 0, x2: 10, y2: 0})
    const b = new Line({x1: 0, y1: 10, x2: 10, y2: 10})
    const g = new Group([a, b], {id: 'group-test'})
    g.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(a.x2).toBeCloseTo(0)
    expect(a.y2).toBeCloseTo(10)
    expect(b.x1).toBeCloseTo(-10)
    expect(b.y1).toBeCloseTo(0)
  })
})

describe('TextShape.rotate (champ angle)', () => {
  it('accumule l\'angle et déplace le coin autour du pivot', () => {
    const t = new TextShape({x: 10, y: 0, source: '', fontSize: 16, fontFamily: 'sans-serif', maxWidth: 100})
    t.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(t.angle).toBeCloseTo(Math.PI / 2)
    expect(t.x).toBeCloseTo(0)
    expect(t.y).toBeCloseTo(10)
  })

  it('sérialise et recharge l\'angle', () => {
    const t = new TextShape({x: 0, y: 0, source: '', fontSize: 16, fontFamily: 'sans-serif', maxWidth: 100})
    t.rotate(0.5, {x: 0, y: 0})
    const json = t.toJSON()
    expect(json.config.angle).toBeCloseTo(0.5)
    const t2 = new TextShape(json.config, json.options)
    expect(t2.angle).toBeCloseTo(0.5)
  })

  it('scale après rotation ne corrompt pas maxWidth', () => {
    const t = new TextShape({x: 0, y: 0, source: '', fontSize: 16, fontFamily: 'sans-serif', maxWidth: 100})
    t.rotate(Math.PI / 4, {x: 0, y: 0})
    t.scale(2, {x: 0, y: 0})
    expect(t.maxWidth).toBeCloseTo(200)
    expect(t.fontSize).toBeCloseTo(32)
  })

  it('hitTest dans le repère tourné', () => {
    const t = new TextShape({x: 0, y: 0, source: '', fontSize: 16, fontFamily: 'sans-serif', maxWidth: 100})
    // box locale 100 x ~24 ; un point à droite (110,10) est HORS box non tournée
    expect(t.hitTest(110, 10, 0)).toBe(false)
    t.rotate(Math.PI / 2, {x: 0, y: 0})  // la box part vers le bas ; (-10,50) est désormais dedans
    expect(t.hitTest(-10, 50, 0)).toBe(true)
  })
})

function makeGraph() {
  return new GraphShape({
    x: 0, y: 0, width: 100, height: 80,
    xMin: -5, xMax: 5, yMin: -5, yMax: 5,
    orthonormal: false, showGrid: true, labelMode: 'all', functions: [],
  })
}

describe('GraphShape.rotate (champ angle)', () => {
  it('accumule l\'angle et déplace le coin', () => {
    const g = makeGraph()
    g.rotate(Math.PI / 2, {x: 0, y: 0})
    expect(g.angle).toBeCloseTo(Math.PI / 2)
  })

  it('sérialise et recharge l\'angle', () => {
    const g = makeGraph()
    g.rotate(0.5, {x: 0, y: 0})
    const json = g.toJSON()
    expect(json.config.angle).toBeCloseTo(0.5)
    const g2 = new GraphShape(json.config, json.options)
    expect(g2.angle).toBeCloseTo(0.5)
  })

  it('scale après rotation ne corrompt pas width/height', () => {
    const g = makeGraph()
    g.rotate(Math.PI / 4, {x: 0, y: 0})
    g.scale(2, {x: 0, y: 0})
    const b = g.getBounds()!
    // bbox tournée d'un rectangle 200x160 à 45° : extension identique sur X et Y
    const diag = (200 + 160) / Math.SQRT2
    expect(b.maxX - b.minX).toBeCloseTo(diag)
    expect(b.maxY - b.minY).toBeCloseTo(diag)
  })
})