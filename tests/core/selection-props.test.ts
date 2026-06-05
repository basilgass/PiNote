import {describe, it, expect} from 'vitest'
import {collectLeaves, commonProps} from '../../src/core/selection-props'
import {Line} from '../../src/shapes/Line'
import {Group} from '../../src/shapes/Group'

function line(id: string, color: string, width: number): Line {
  const l = new Line({x1: 0, y1: 0, x2: 10, y2: 0})
  l.id = id
  l.color = color
  l.width = width
  l.lineStyle = 'solid'
  return l
}

describe('collectLeaves', () => {
  it('résout les ids de premier niveau en shapes', () => {
    const a = line('a', '#000', 2)
    const b = line('b', '#000', 2)
    const leaves = collectLeaves([a, b], ['a', 'b'])
    expect(leaves.map(s => s.id)).toEqual(['a', 'b'])
  })

  it('descend récursivement dans les groupes', () => {
    const a = line('a', '#000', 2)
    const b = line('b', '#000', 2)
    const g = new Group([a, b], {id: 'g1'})
    const c = line('c', '#000', 2)
    const leaves = collectLeaves([g, c], ['g1', 'c'])
    expect(leaves.map(s => s.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('ignore les ids inconnus', () => {
    const a = line('a', '#000', 2)
    expect(collectLeaves([a], ['a', 'zzz']).map(s => s.id)).toEqual(['a'])
  })
})

describe('commonProps', () => {
  it('renvoie la valeur partagée quand toutes identiques', () => {
    const a = line('a', '#ff0000', 4)
    const b = line('b', '#ff0000', 4)
    const c = commonProps([a, b])
    expect(c.color).toBe('#ff0000')
    expect(c.width).toBe(4)
    expect(c.lineStyle).toBe('solid')
  })

  it('renvoie undefined pour un champ hétérogène', () => {
    const a = line('a', '#ff0000', 4)
    const b = line('b', '#00ff00', 4)
    const c = commonProps([a, b])
    expect(c.color).toBeUndefined()
    expect(c.width).toBe(4)
  })

  it('lot vide → objet vide', () => {
    expect(commonProps([])).toEqual({})
  })
})
