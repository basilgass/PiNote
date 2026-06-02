import {describe, it, expect} from 'vitest'
import {handleCorners, resolvePivot, scaleFactorFrom, type ResizeHandle} from '../../src/core/selection-scale'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const B: Bounds = {minX: 0, minY: 0, maxX: 100, maxY: 50}

describe('selection-scale', () => {
  it('handleCorners renvoie les 4 coins étendus du padding', () => {
    const c = handleCorners(B, 10)
    expect(c.tl).toEqual({x: -10, y: -10})
    expect(c.tr).toEqual({x: 110, y: -10})
    expect(c.bl).toEqual({x: -10, y: 60})
    expect(c.br).toEqual({x: 110, y: 60})
  })

  it('resolvePivot mode corner = coin opposé', () => {
    expect(resolvePivot(B, 'br', 'corner', 10)).toEqual({x: -10, y: -10}) // opposé de br = tl
    expect(resolvePivot(B, 'tl', 'corner', 10)).toEqual({x: 110, y: 60})  // opposé de tl = br
    expect(resolvePivot(B, 'tr', 'corner', 10)).toEqual({x: -10, y: 60})  // opposé de tr = bl
    expect(resolvePivot(B, 'bl', 'corner', 10)).toEqual({x: 110, y: -10}) // opposé de bl = tr
  })

  it('resolvePivot mode center = centre de la bbox (padding sans effet sur le centre)', () => {
    expect(resolvePivot(B, 'br', 'center', 10)).toEqual({x: 50, y: 25})
    expect(resolvePivot(B, 'tl', 'center', 0)).toEqual({x: 50, y: 25})
  })

  it('scaleFactorFrom = dist(pivot,souris)/dist(pivot,coin)', () => {
    const pivot = {x: 0, y: 0}
    const startCorner = {x: 3, y: 4}            // dist 5
    expect(scaleFactorFrom(pivot, startCorner, {x: 6, y: 8})).toBeCloseTo(2)   // dist 10 → 2
    expect(scaleFactorFrom(pivot, startCorner, {x: 1.5, y: 2})).toBeCloseTo(0.5) // dist 2.5 → 0.5
  })

  it('scaleFactorFrom clampe au minimum positif (pas de collapse/flip)', () => {
    const pivot = {x: 0, y: 0}
    const startCorner = {x: 10, y: 0}
    expect(scaleFactorFrom(pivot, startCorner, {x: 0, y: 0}, 0.05)).toBe(0.05) // souris sur le pivot
  })

  it('scaleFactorFrom renvoie 1 si le coin coïncide avec le pivot (référence nulle)', () => {
    expect(scaleFactorFrom({x: 5, y: 5}, {x: 5, y: 5}, {x: 9, y: 9})).toBe(1)
  })
})
