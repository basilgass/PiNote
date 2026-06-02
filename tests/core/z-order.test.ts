import {describe, it, expect} from 'vitest'
import {reorder, moveItem} from '../../src/core/z-order'

describe('z-order — reorder (ordre = ordre de dessin, fin = premier plan)', () => {
  it('front : sélection déplacée à la fin, ordre relatif préservé', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'front')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('back : sélection déplacée au début, ordre relatif préservé', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'back')).toEqual(['b', 'c', 'a', 'd'])
  })

  it('forward : le bloc sélectionné monte d\'un cran vers la fin', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'forward')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('backward : le bloc sélectionné descend d\'un cran vers le début', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'backward')).toEqual(['b', 'c', 'a', 'd'])
  })

  it('forward en tête de pile : no-op', () => {
    expect(reorder(['a', 'b', 'c'], new Set(['c']), 'forward')).toEqual(['a', 'b', 'c'])
  })

  it('backward en fond de pile : no-op', () => {
    expect(reorder(['a', 'b', 'c'], new Set(['a']), 'backward')).toEqual(['a', 'b', 'c'])
  })
})

describe('z-order — moveItem (glisser)', () => {
  it('déplace un id avant la cible', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 'd', 'b', true)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('déplace un id après la cible', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 'a', 'c', false)).toEqual(['b', 'c', 'a', 'd'])
  })

  it('drag sur lui-même : inchangé', () => {
    expect(moveItem(['a', 'b', 'c'], 'b', 'b', true)).toEqual(['a', 'b', 'c'])
  })
})
