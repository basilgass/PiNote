import {describe, it, expect} from 'vitest'
import {widthPresets, defaultToolWidth, maxToolWidth} from '../../src/core/tool-widths'

describe('tool-widths', () => {
  it('préréglages par outil (fin / normal / large)', () => {
    expect(widthPresets('pen')).toEqual([1, 2, 4])
    expect(widthPresets('highlighter')).toEqual([16, 24, 32])
    expect(widthPresets('eraser')).toEqual([20, 50, 100])
    expect(widthPresets('text')).toEqual([16, 24, 32])
    expect(widthPresets('circle')).toEqual([1, 2, 4])
  })

  it('défaut = préréglage « normal » (cellule du milieu)', () => {
    expect(defaultToolWidth('pen')).toBe(2)
    expect(defaultToolWidth('highlighter')).toBe(24)
    expect(defaultToolWidth('eraser')).toBe(50)
    expect(defaultToolWidth('circle')).toBe(2)
  })

  it('largeur max par outil', () => {
    expect(maxToolWidth('eraser')).toBe(120)
    expect(maxToolWidth('text')).toBe(72)
    expect(maxToolWidth('pen')).toBe(30)
  })
})
