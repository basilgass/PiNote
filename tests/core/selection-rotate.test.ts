import {describe, it, expect} from 'vitest'
import {rotatePoint, rotatedRectAABB} from '../../src/core/selection-rotate'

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