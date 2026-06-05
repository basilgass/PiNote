import {describe, it, expect} from 'vitest'
import {
  boxFromBounds, boxCorners, boxCenter, oppositeCorner, boxAABB,
  hitBoxCorner, translateBox, scaleBox, rotateBox,
  type SelectionBox,
} from '../../src/core/selection-box'

describe('boxFromBounds', () => {
  it('convertit une AABB en boîte angle=0 centrée', () => {
    const box = boxFromBounds({minX: 0, minY: 0, maxX: 10, maxY: 6})
    expect(box).toEqual({cx: 5, cy: 3, hw: 5, hh: 3, angle: 0})
  })
})

describe('boxCorners', () => {
  it('angle=0, pad=0 : coins = coins de la bbox', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
    const c = boxCorners(box, 0)
    expect(c.tl).toEqual({x: 0, y: 0})
    expect(c.tr).toEqual({x: 10, y: 0})
    expect(c.bl).toEqual({x: 0, y: 6})
    expect(c.br).toEqual({x: 10, y: 6})
  })

  it('pad élargit le long des axes locaux', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
    const c = boxCorners(box, 2)
    expect(c.tl).toEqual({x: -2, y: -2})
    expect(c.br).toEqual({x: 12, y: 8})
  })

  it('angle=90° : tourne les coins autour du centre', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: Math.PI / 2}
    const c = boxCorners(box, 0)
    // tl (0,0) tourné de 90° autour de (5,3) -> (8,-2)
    expect(c.tl.x).toBeCloseTo(8)
    expect(c.tl.y).toBeCloseTo(-2)
  })
})

describe('boxCenter', () => {
  it('renvoie le centre', () => {
    expect(boxCenter({cx: 5, cy: 3, hw: 5, hh: 3, angle: 1})).toEqual({x: 5, y: 3})
  })
})

describe('oppositeCorner', () => {
  it('tl -> coin br', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
    expect(oppositeCorner(box, 'tl', 0)).toEqual({x: 10, y: 6})
  })
})

describe('boxAABB', () => {
  it('angle=0 : AABB = bbox d origine', () => {
    const box = boxFromBounds({minX: 0, minY: 0, maxX: 10, maxY: 6})
    expect(boxAABB(box)).toEqual({minX: 0, minY: 0, maxX: 10, maxY: 6})
  })

  it('angle=90° : extents X/Y échangés', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: Math.PI / 2}
    const a = boxAABB(box)
    expect(a.minX).toBeCloseTo(2)
    expect(a.maxX).toBeCloseTo(8)
    expect(a.minY).toBeCloseTo(-2)
    expect(a.maxY).toBeCloseTo(8)
  })
})

describe('hitBoxCorner', () => {
  const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
  it('détecte le coin sous le point (dans la tolérance)', () => {
    expect(hitBoxCorner(box, {x: 0.5, y: 0.5}, 0, 2)).toBe('tl')
  })
  it('renvoie null si aucun coin proche', () => {
    expect(hitBoxCorner(box, {x: 5, y: 3}, 0, 2)).toBeNull()
  })
})

describe('translateBox', () => {
  it('déplace le centre, conserve extents/angle', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0.4}
    expect(translateBox(box, 2, -1)).toEqual({cx: 7, cy: 2, hw: 5, hh: 3, angle: 0.4})
  })
})

describe('scaleBox', () => {
  it('met le centre à l échelle autour du pivot et multiplie les extents', () => {
    const box: SelectionBox = {cx: 10, cy: 0, hw: 5, hh: 3, angle: 0.2}
    const out = scaleBox(box, 2, {x: 0, y: 0})
    expect(out.cx).toBeCloseTo(20)
    expect(out.cy).toBeCloseTo(0)
    expect(out.hw).toBeCloseTo(10)
    expect(out.hh).toBeCloseTo(6)
    expect(out.angle).toBeCloseTo(0.2)
  })
})

describe('rotateBox', () => {
  it('tourne le centre autour du pivot et accumule l angle', () => {
    const box: SelectionBox = {cx: 10, cy: 0, hw: 5, hh: 3, angle: 0}
    const out = rotateBox(box, Math.PI / 2, {x: 0, y: 0})
    expect(out.cx).toBeCloseTo(0)
    expect(out.cy).toBeCloseTo(10)
    expect(out.hw).toBeCloseTo(5)
    expect(out.hh).toBeCloseTo(3)
    expect(out.angle).toBeCloseTo(Math.PI / 2)
  })
})
