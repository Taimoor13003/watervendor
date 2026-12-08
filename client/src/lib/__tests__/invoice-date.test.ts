import { describe, expect, it } from 'vitest'
import { formatInvoiceDate, parseInvoiceDate } from '../invoice-date'

describe('invoice date', () => {
  it('prints the day like the desktop invoice', () => {
    expect(formatInvoiceDate('2026-12-07')).toBe('Monday, 07 December, 2026')
    expect(formatInvoiceDate('2026-11-30')).toBe('Monday, 30 November, 2026')
  })

  it('takes only a real calendar day', () => {
    expect(parseInvoiceDate('2026-11-30')).toBe('2026-11-30')
    expect(parseInvoiceDate('2026-02-30')).toBeNull()
    expect(parseInvoiceDate('30/11/2026')).toBeNull()
    expect(parseInvoiceDate(undefined)).toBeNull()
  })
})
