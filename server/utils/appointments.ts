import type { Appointment, Prisma, PrismaClient } from '../../prisma/generated/client'

export interface AppointmentBalance {
  /** Achetés - tenus. */
  remaining: number
  /** Achetés - tenus - prévus. */
  bookable: number
}

export class NoBookableAppointmentError extends Error {
  constructor() {
    super('Aucun rendez-vous réservable pour cette inscription')
    this.name = 'NoBookableAppointmentError'
  }
}

/**
 * Les annulations et les absences ne coûtent rien.
 * Un rendez-vous passé mais encore SCHEDULED reste compté, tant que la doula n'a pas dit s'il a été tenu.
 */
export async function getAppointmentBalance(
  db: PrismaClient | Prisma.TransactionClient,
  enrollmentId: string,
): Promise<AppointmentBalance> {
  const { includedAppointments } = await db.enrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    select: { includedAppointments: true },
  })
  const completed = await db.appointment.count({ where: { enrollmentId, status: 'COMPLETED' } })
  const scheduled = await db.appointment.count({ where: { enrollmentId, status: 'SCHEDULED' } })

  const remaining = includedAppointments - completed
  return { remaining, bookable: remaining - scheduled }
}

interface NewAppointment {
  enrollmentId: string
  doulaId: string
  startsAt: Date
  endsAt: Date
}

/** Seule façon de réserver : le verrou empêche deux réservations simultanées de dépasser le solde. */
export async function bookAppointment(db: PrismaClient, data: NewAppointment): Promise<Appointment> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "enrollments" WHERE "id" = ${data.enrollmentId}::uuid FOR UPDATE`

    const { bookable } = await getAppointmentBalance(tx, data.enrollmentId)
    if (bookable <= 0) throw new NoBookableAppointmentError()

    return tx.appointment.create({ data })
  })
}
