import type { Prisma } from '@prisma/client'

// A customer's delivery days live in customer_schedule, one flag column per
// weekday, exactly as in the desktop RMS. Delivery Tickets prints a ticket for
// every customer whose flag is on for the chosen day.
export const DELIVERY_DAYS = [
  { key: 'sunday', label: 'Sun', column: 'issunday' },
  { key: 'monday', label: 'Mon', column: 'ismonday' },
  { key: 'tuesday', label: 'Tue', column: 'istuesday' },
  { key: 'wednesday', label: 'Wed', column: 'iswednesday' },
  { key: 'thursday', label: 'Thu', column: 'isthursday' },
  { key: 'friday', label: 'Fri', column: 'isfriday' },
  { key: 'saturday', label: 'Sat', column: 'issaturday' }
] as const

export type DeliveryDayKey = (typeof DELIVERY_DAYS)[number]['key']
type ScheduleColumn = (typeof DELIVERY_DAYS)[number]['column']
type ScheduleRow = Partial<Record<ScheduleColumn, boolean | null>>

/** Days switched on across the customer's schedule rows, in week order. */
export const deliveryDaysFromRows = (rows: ScheduleRow[]): DeliveryDayKey[] =>
  DELIVERY_DAYS.filter(day => rows.some(row => row[day.column] === true)).map(day => day.key)

/** Keeps only real weekday names from a request body; anything else is dropped. */
export const parseDeliveryDays = (value: unknown): DeliveryDayKey[] => {
  if (!Array.isArray(value)) return []
  const wanted = new Set(value.map(v => String(v).toLowerCase()))

  return DELIVERY_DAYS.filter(day => wanted.has(day.key)).map(day => day.key)
}

/**
 * Replaces the customer's schedule with one row holding exactly these days.
 * Imported customers can have more than one schedule row; collapsing them stops
 * the same customer getting two tickets for one day.
 */
export const saveDeliveryDays = async (
  tx: Prisma.TransactionClient,
  customerid: number,
  days: DeliveryDayKey[]
) => {
  const on = new Set(days)
  const flags = Object.fromEntries(DELIVERY_DAYS.map(day => [day.column, on.has(day.key)])) as Record<
    ScheduleColumn,
    boolean
  >

  await tx.customer_schedule.deleteMany({ where: { customerid } })
  await tx.customer_schedule.create({ data: { customerid, ...flags } })
}
