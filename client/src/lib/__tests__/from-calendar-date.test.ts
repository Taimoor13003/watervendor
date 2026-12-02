import { describe, expect, it } from 'vitest'
import { format } from 'date-fns'
import { fromCalendarDate, toCalendarDateString } from '../calendar-date'
import { formatDisplayDate } from '../display-date'

// Run under any TZ (the office PC was set far west of UTC): the stored day must
// come back as the same day, never the one before.
describe('fromCalendarDate', () => {
  it('reads a stored day as that day at local midnight', () => {
    const date = fromCalendarDate('2026-12-14T00:00:00.000Z')!
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2026, 11, 14, 0])
    expect(format(fromCalendarDate('2026-12-19')!, 'dd/MM/yyyy')).toBe('19/12/2026')
  })

  it('round-trips through a date picker unchanged', () => {
    expect(toCalendarDateString(fromCalendarDate('2026-12-14T00:00:00.000Z'))).toBe('2026-12-14')
    expect(toCalendarDateString(fromCalendarDate('2026-01-01T00:00:00.000Z'))).toBe('2026-01-01')
  })

  it('leaves a picked Date alone and rejects empty or invalid values', () => {
    const picked = new Date(2026, 11, 14)
    expect(fromCalendarDate(picked)).toBe(picked)
    expect(fromCalendarDate('')).toBeNull()
    expect(fromCalendarDate(null)).toBeNull()
    expect(fromCalendarDate('not a date')).toBeNull()
  })

  it('shows stored days by their own date in lists', () => {
    expect(formatDisplayDate('2026-12-14T00:00:00.000Z')).toBe('14/12/2026')
  })
})
