import { describe, expect, it } from 'vitest'
import { computeSlots, isInsideHours } from '../../server/utils/slots'
import type { Agenda } from '../../server/utils/slots'
import { formatMoment, formatTime, fromLocal, getLocalDay } from '../../shared/utils/zones'

const PARIS = 'Europe/Paris'
const MONTREAL = 'America/Toronto'
const week = [1, 2, 3, 4, 5, 6, 7]
const agenda = (data: Partial<Agenda> = {}): Agenda => ({
  timezone: PARIS, callMinutes: 20, minNoticeHours: 24, openDays: 30, breakMinutes: 10, maxPerDay: 20,
  hours: week.map(weekday => ({ weekday, startMinute: 9 * 60, endMinute: 11 * 60 })), exceptions: [], busy: [], ...data,
})
const paris = (day: string, hour: number) => fromLocal(day, hour * 60, PARIS)
const busy = (day: string, hour: number, minutes = 20, isCall = true) => ({ startsAt: new Date(paris(day, hour)), endsAt: new Date(paris(day, hour) + minutes * 60_000), isCall })
const on = (slots: number[], day: string, zone = PARIS) => slots.filter(slot => getLocalDay(slot, zone) === day).map(slot => formatTime(slot, zone))
const now = new Date(paris('2027-01-11', 8))

describe('créneaux libres', () => {
  it('propose des heures régulières dans les plages, jamais au-delà', () => {
    expect(on(computeSlots(agenda(), now), '2027-01-13')).toEqual(['9 h', '9 h 30', '10 h', '10 h 30'])
  })

  it('respecte le délai minimum et la fin des réservations ouvertes', () => {
    const slots = computeSlots(agenda({ minNoticeHours: 26, openDays: 3 }), now)
    expect(on(slots, '2027-01-11')).toEqual([])
    expect(on(slots, '2027-01-12')).toEqual(['10 h', '10 h 30'])
    expect(slots.every(slot => slot <= now.getTime() + 3 * 86_400_000)).toBe(true)
    expect(on(slots, '2027-01-14')).toEqual([])
  })

  it('retire un appel, un rendez-vous ou une séance, avec la pause de chaque côté', () => {
    expect(on(computeSlots(agenda({ busy: [busy('2027-01-13', 9.5)] }), now), '2027-01-13')).toEqual(['9 h', '10 h', '10 h 30'])
    expect(on(computeSlots(agenda({ busy: [busy('2027-01-13', 9.5, 25)] }), now), '2027-01-13')).toEqual(['9 h', '10 h 30'])
    expect(on(computeSlots(agenda({ busy: [busy('2027-01-13', 8, 90, false)] }), now), '2027-01-13')).toEqual(['10 h', '10 h 30'])
  })

  it('compte les appels du jour, mais pas les rendez-vous ni les séances', () => {
    const full = agenda({ maxPerDay: 1, busy: [busy('2027-01-13', 9)] })
    expect(on(computeSlots(full, now), '2027-01-13')).toEqual([])
    expect(on(computeSlots(full, now), '2027-01-14')).toHaveLength(4)
    expect(on(computeSlots(agenda({ maxPerDay: 1, busy: [busy('2027-01-13', 9, 20, false)] }), now), '2027-01-13')).toHaveLength(3)
  })

  it('un blocage l\'emporte sur les horaires et sur une ouverture en plus', () => {
    const exceptions: Agenda['exceptions'] = [
      { kind: 'OPEN', firstDay: '2027-01-13', lastDay: '2027-01-13', startMinute: 11 * 60, endMinute: 12 * 60 },
      { kind: 'BLOCKED', firstDay: '2027-01-13', lastDay: '2027-01-13', startMinute: 9 * 60, endMinute: 10 * 60 },
      { kind: 'BLOCKED', firstDay: '2027-01-14', lastDay: '2027-01-15', startMinute: 0, endMinute: 1440 },
    ]
    const slots = computeSlots(agenda({ exceptions }), now)
    expect(on(slots, '2027-01-13')).toEqual(['10 h', '10 h 30', '11 h', '11 h 30'])
    expect([...on(slots, '2027-01-14'), ...on(slots, '2027-01-15')]).toEqual([])
  })

  it('dit si un appel déjà pris tient encore dans les horaires', () => {
    const [start, end] = [new Date(paris('2027-01-13', 9)), new Date(paris('2027-01-13', 9) + 20 * 60_000)]
    expect(isInsideHours(agenda(), start, end)).toBe(true)
    expect(isInsideHours(agenda({ hours: [] }), start, end)).toBe(false)
    expect(isInsideHours(agenda({ exceptions: [{ kind: 'BLOCKED', firstDay: '2027-01-13', lastDay: '2027-01-13', startMinute: 0, endMinute: 1440 }] }), start, end)).toBe(false)
  })
})

describe('doula à Paris, mère à Montréal, en 2027', () => {
  // L'Amérique du Nord change d'heure le 14 mars et le 7 novembre, l'Europe le 28 mars et le 31 octobre.
  it.each([
    ['2027-03-12', 9], ['2027-03-15', 10], ['2027-03-26', 10], ['2027-03-29', 9],
    ['2027-10-29', 9], ['2027-11-01', 10], ['2027-11-05', 10], ['2027-11-08', 9],
  ])('le %s, 15 h à Paris est %i h à Montréal', (day, hour) => {
    const slots = computeSlots(agenda({ hours: week.map(weekday => ({ weekday, startMinute: 15 * 60, endMinute: 15 * 60 + 20 })) }), new Date(paris(day, 8) - 3 * 86_400_000))
    expect(on(slots, day)).toEqual(['15 h'])
    expect(on(slots, day, MONTREAL)).toEqual([`${hour}\u00A0h`])
  })

  it('garde l\'heure de la doula le jour même du changement', () => {
    for (const day of ['2027-03-28', '2027-10-31']) expect(on(computeSlots(agenda(), new Date(paris(day, 8) - 2 * 86_400_000)), day), day).toEqual(['9 h', '9 h 30', '10 h', '10 h 30'])
  })

  it('une plage de nuit perd ou gagne une heure réelle, sans créneau en double', () => {
    const night = agenda({ hours: week.map(weekday => ({ weekday, startMinute: 60, endMinute: 240 })) })
    for (const [day, count] of [['2027-03-27', 6], ['2027-03-28', 4], ['2027-10-31', 8]] as const) {
      const slots = computeSlots(night, new Date(paris(day, 0) - 2 * 86_400_000)).filter(slot => getLocalDay(slot, PARIS) === day)
      expect(slots, day).toHaveLength(count)
      expect(new Set(slots).size).toBe(count)
    }
  })

  it('une heure qui n\'existe pas avance ; une heure en double est la première', () => {
    expect(new Date(fromLocal('2027-03-28', 150, PARIS)).toISOString()).toBe('2027-03-28T01:30:00.000Z')
    expect(new Date(fromLocal('2027-10-31', 150, PARIS)).toISOString()).toBe('2027-10-31T00:30:00.000Z')
    expect(new Date(fromLocal('2027-01-13', 1440, PARIS)).toISOString()).toBe('2027-01-13T23:00:00.000Z')
    expect(formatMoment(paris('2027-01-13', 0.5), MONTREAL)).toBe('mardi 12 janvier à 18 h 30')
  })
})
