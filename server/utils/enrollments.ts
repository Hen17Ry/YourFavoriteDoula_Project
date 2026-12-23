interface AccessPeriod {
  accessMonths: number
  purchasedAt: Date
  /** Fin du groupe ; null pour un accompagnement individuel. */
  cohortEndsAt: Date | null
}

/**
 * Fin d'accès au programme, à enregistrer dans enrollments.ends_at.
 * Le délai part de la fin du groupe ou, en individuel, de la date d'achat.
 */
export function getAccessEnd({ accessMonths, purchasedAt, cohortEndsAt }: AccessPeriod): Date {
  const end = new Date(cohortEndsAt ?? purchasedAt)
  const day = end.getUTCDate()
  end.setUTCMonth(end.getUTCMonth() + accessMonths)
  // Le 29 février + 12 mois donne le 28 février, et non le 1er mars.
  if (end.getUTCDate() !== day) end.setUTCDate(0)
  return end
}
