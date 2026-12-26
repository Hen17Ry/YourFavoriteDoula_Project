import { describe, expect, it } from 'vitest'
import { addMonths, getStage, isInWindow, MOMENTS } from '../../server/utils/weekly-rules'

describe('étape', () => {
  const none = { dueDate: null, birthDate: null }
  it('jamais de naissance déduite d\'une date passée', () => {
    expect(getStage(none, '2027-02-02')).toEqual({ kind: 'none' })
    expect(getStage({ ...none, dueDate: '2027-02-02' }, '2027-02-02')).toEqual({ kind: 'message', stage: 'PREGNANCY', week: 40 })
    expect(getStage({ ...none, dueDate: '2027-02-01' }, '2027-02-02')).toEqual({ kind: 'passed' })
    expect(getStage({ ...none, dueDate: '2027-02-08' }, '2027-02-02')).toEqual({ kind: 'message', stage: 'PREGNANCY', week: 39 })
    expect(getStage({ ...none, birthDate: '2027-02-03' }, '2027-02-02')).toEqual({ kind: 'none' })
  })
  it('trois mois jour pour jour, et la semaine 13 existe', () => {
    const at = (today: string) => getStage({ dueDate: null, birthDate: '2027-01-01' }, today)
    expect(at('2027-01-01')).toMatchObject({ week: 0 })
    expect(at('2027-03-31')).toMatchObject({ week: 12 })
    expect(at('2027-04-01')).toEqual({ kind: 'none' })
    expect(getStage({ dueDate: null, birthDate: '2027-07-01' }, '2027-09-30')).toMatchObject({ week: 13 })
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28')
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29')
  })
  it('aucune minute de la nuit n\'est dans une fenêtre', () => {
    for (const moment of Object.keys(MOMENTS) as (keyof typeof MOMENTS)[]) for (let minute = 0; minute < 1440; minute++) if (isInWindow(minute, moment)) {
      expect(minute).toBeGreaterThanOrEqual(8 * 60)
      expect(minute).toBeLessThan(21 * 60)
    }
  })
})
