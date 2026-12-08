// The date printed on an invoice ("Date: Monday, 07 December, 2026"). It is
// today in Pakistan unless the client picks another day on the invoice screen,
// for a customer who wants the bill dated earlier or later. Like the deposit it
// is not saved: it travels with the print page, the PDF download and the
// WhatsApp link.

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

/** A real calendar day written as "yyyy-MM-dd", or null. */
export const parseInvoiceDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)

  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value
}

/** "2026-12-07" as "Monday, 07 December, 2026", whatever the computer's time zone. */
export const formatInvoiceDate = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`)

  return `${DAYS[date.getUTCDay()]}, ${String(date.getUTCDate()).padStart(2, '0')} ${
    MONTHS[date.getUTCMonth()]
  }, ${date.getUTCFullYear()}`
}
