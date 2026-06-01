import {describe, it, expect} from 'vitest'
import {pointInRect, segmentIntersectsRect, circleIntersectsRect} from '../../src/shapes/rect-intersect'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const rect: Bounds = {minX: 0, minY: 0, maxX: 10, maxY: 10}

describe('pointInRect', () => {
  it('détecte un point intérieur', () => {
    expect(pointInRect(5, 5, rect)).toBe(true)
  })
  it('rejette un point extérieur', () => {
    expect(pointInRect(20, 5, rect)).toBe(false)
  })
})

describe('segmentIntersectsRect', () => {
  it('vrai quand une extrémité est dedans', () => {
    expect(segmentIntersectsRect(5, 5, 50, 50, rect)).toBe(true)
  })
  it('vrai quand le segment traverse sans extrémité dedans', () => {
    expect(segmentIntersectsRect(-5, 5, 50, 5, rect)).toBe(true)
  })
  it('faux quand le segment est entièrement à côté', () => {
    expect(segmentIntersectsRect(20, 0, 20, 10, rect)).toBe(false)
  })
})

describe('circleIntersectsRect', () => {
  it('vrai quand le disque recouvre le rect', () => {
    expect(circleIntersectsRect(5, 5, 2, rect)).toBe(true)
  })
  it('vrai quand le cercle déborde mais touche un coin', () => {
    expect(circleIntersectsRect(-2, -2, 4, rect)).toBe(true)
  })
  it('faux quand le disque est loin', () => {
    expect(circleIntersectsRect(50, 50, 5, rect)).toBe(false)
  })
})