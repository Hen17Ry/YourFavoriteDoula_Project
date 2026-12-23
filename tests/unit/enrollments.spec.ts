import { describe, expect, it } from 'vitest'
import { getAccessEnd } from '../../server/utils/enrollments'

const purchasedAt = new Date('2027-01-15T10:00:00Z')

describe('getAccessEnd', () => {
  it('part de la fin du groupe', () => {
    const cohortEndsAt = new Date('2027-03-20T18:30:00Z')
    expect(getAccessEnd({ accessMonths: 12, purchasedAt, cohortEndsAt })).toEqual(new Date('2028-03-20T18:30:00Z'))
  })

  it('part de la date d\'achat en individuel', () => {
    expect(getAccessEnd({ accessMonths: 12, purchasedAt, cohortEndsAt: null })).toEqual(new Date('2028-01-15T10:00:00Z'))
  })

  it('reste dans le bon mois quand le jour n\'existe pas', () => {
    const leapDay = new Date('2028-02-29T10:00:00Z')
    expect(getAccessEnd({ accessMonths: 12, purchasedAt: leapDay, cohortEndsAt: null }))
      .toEqual(new Date('2029-02-28T10:00:00Z'))
  })
})
