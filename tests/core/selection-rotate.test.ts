import {describe, it, expect} from 'vitest'
import {rotatePoint, rotatedRectAABB, snapRotation} from '../../src/core/selection-rotate'

describe('rotatePoint', () => {
  it('tourne de 90° autour de l\'origine', () => {
    const r = rotatePoint({x: 10, y: 0}, Math.PI / 2, {x: 0, y: 0})
    expect(r.x).toBeCloseTo(0)
    expect(r.y).toBeCloseTo(10)
  })
  it('laisse le pivot invariant', () => {
    const r = rotatePoint({x: 5, y: 5}, 1.234, {x: 5, y: 5})
    expect(r.x).toBeCloseTo(5)
    expect(r.y).toBeCloseTo(5)
  })
  it('tourne autour d\'un pivot non nul', () => {
    const r = rotatePoint({x: 2, y: 1}, Math.PI / 2, {x: 1, y: 1})
    expect(r.x).toBeCloseTo(1)
    expect(r.y).toBeCloseTo(2)
  })
})

describe('rotatedRectAABB', () => {
  it('boîte alignée aux axes inchangée à angle 0', () => {
    const b = rotatedRectAABB(0, 0, 10, 4, 0)
    expect(b).toEqual({minX: 0, minY: 0, maxX: 10, maxY: 4})
  })
  it('AABB d\'une boîte tournée de 90° autour de son coin haut-gauche', () => {
    const b = rotatedRectAABB(0, 0, 10, 4, Math.PI / 2)
    // largeur 10 part vers +y, hauteur 4 part vers -x
    expect(b.minX).toBeCloseTo(-4)
    expect(b.maxX).toBeCloseTo(0)
    expect(b.minY).toBeCloseTo(0)
    expect(b.maxY).toBeCloseTo(10)
  })
})

describe('snapRotation (distance-gated 15°)', () => {
  const R = 60
  it('libre quand le curseur est loin du pivot', () => {
    const a = 0.5 // ~28.6°, pas un multiple de 15
    expect(snapRotation(a, 200, R)).toBeCloseTo(a)
  })
  it('quantifie à 15° quand le curseur est proche du pivot', () => {
    // 0.5 rad ≈ 28.6° → multiple de 15° le plus proche : 30° = π/6
    expect(snapRotation(0.5, 10, R)).toBeCloseTo(Math.PI / 6)
  })
  it('quantifie les angles négatifs', () => {
    expect(snapRotation(-Math.PI / 12 + 0.01, 0, R)).toBeCloseTo(-Math.PI / 12)
  })
})