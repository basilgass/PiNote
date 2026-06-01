import {describe, it, expect} from 'vitest'
import {Segment} from '../../src/shapes/Segment'
import {Stroke} from '../../src/shapes/Stroke'
import {Circle} from '../../src/shapes/Circle'
import {Line} from '../../src/shapes/Line'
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

describe('Circle.intersectsRect (disque)', () => {
  it('vrai quand le disque recouvre le rect', () => {
    const c = new Circle({cx: 5, cy: 5, radius: 2})
    expect(c.intersectsRect(rect)).toBe(true)
  })
  it('faux quand la bbox chevauche mais le disque n\'atteint pas le rect (coin)', () => {
    // bbox -6..0 chevauche le rect en (0,0), mais le disque (dist coin ≈4.24 > 3) ne touche pas
    const c = new Circle({cx: -3, cy: -3, radius: 3})
    expect(c.intersectsRect(rect)).toBe(false)
  })
})

describe('Line.intersectsRect (droite infinie)', () => {
  it('vrai même quand le rect est au-delà des 2 points définissant la droite', () => {
    // Droite horizontale y=5 définie par 2 points loin à gauche du rect.
    const l = new Line({x1: -100, y1: 5, x2: -90, y2: 5})
    expect(l.intersectsRect(rect)).toBe(true)
  })
  it('faux quand la droite passe à côté du rect', () => {
    const l = new Line({x1: -100, y1: 50, x2: -90, y2: 50})
    expect(l.intersectsRect(rect)).toBe(false)
  })
})
