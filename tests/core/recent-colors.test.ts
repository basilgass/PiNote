import {describe, it, expect} from 'vitest'
import {pushRecentColor} from '../../src/core/recent-colors'

describe('pushRecentColor', () => {
  it('insère une nouvelle couleur en tête', () => {
    expect(pushRecentColor(['#aaa'], '#bbb', 8)).toEqual(['#bbb', '#aaa'])
  })

  it('déduplique : une couleur déjà présente remonte en tête sans doublon', () => {
    expect(pushRecentColor(['#aaa', '#bbb', '#ccc'], '#ccc', 8)).toEqual(['#ccc', '#aaa', '#bbb'])
  })

  it('plafonne la liste à `max`', () => {
    const list = ['#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8']
    expect(pushRecentColor(list, '#9', 8)).toEqual(['#9', '#1', '#2', '#3', '#4', '#5', '#6', '#7'])
  })

  it('ne mute pas la liste d\'entrée', () => {
    const list = ['#aaa']
    pushRecentColor(list, '#bbb', 8)
    expect(list).toEqual(['#aaa'])
  })
})
