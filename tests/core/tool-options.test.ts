import {describe, it, expect} from 'vitest'
import {defaultToolOptions, toolOptionFlags, hasToolOptions} from '../../src/core/tool-options'

describe('defaultToolOptions', () => {
  it('vecteur : flèche à l\'arrivée par défaut', () => {
    expect(defaultToolOptions('vector').arrowEnd).toBe(true)
  })
  it('autres outils : pas de flèche par défaut', () => {
    expect(defaultToolOptions('segment').arrowEnd).toBe(false)
    expect(defaultToolOptions('pen').arrowEnd).toBe(false)
  })
  it('défauts neutres', () => {
    const o = defaultToolOptions('pen')
    expect(o.lineStyle).toBe('solid')
    expect(o.arrowStyle).toBe('filled')
    expect(o.bezier).toBe(true)
    expect(o.fill).toBe(false)
    expect(o.fillOpacity).toBe(0.3)
    expect(o.sector).toBe(false)
  })
})

describe('toolOptionFlags', () => {
  it('segment : style de trait + flèches', () => {
    expect(toolOptionFlags('segment')).toEqual({lineStyle: true, arrows: true, bezier: false, fill: false, sector: false})
  })
  it('droite : style de trait seul (pas de flèches)', () => {
    expect(toolOptionFlags('line')).toEqual({lineStyle: true, arrows: false, bezier: false, fill: false, sector: false})
  })
  it('arc : flèches + remplissage + secteur', () => {
    expect(toolOptionFlags('arc')).toEqual({lineStyle: false, arrows: true, bezier: false, fill: true, sector: true})
  })
  it('crayon : lissage seul', () => {
    expect(toolOptionFlags('pen')).toEqual({lineStyle: false, arrows: false, bezier: true, fill: false, sector: false})
  })
  it('cercle/rectangle/polygone : remplissage', () => {
    expect(toolOptionFlags('circle').fill).toBe(true)
    expect(toolOptionFlags('rectangle').fill).toBe(true)
    expect(toolOptionFlags('polygon').fill).toBe(true)
  })
})

describe('hasToolOptions', () => {
  it('vrai si au moins une section', () => {
    expect(hasToolOptions('segment')).toBe(true)
    expect(hasToolOptions('arc')).toBe(true)
  })
  it('faux pour les outils sans option (surligneur, texte, sélection)', () => {
    expect(hasToolOptions('highlighter')).toBe(false)
    expect(hasToolOptions('text')).toBe(false)
    expect(hasToolOptions('select')).toBe(false)
  })
})
