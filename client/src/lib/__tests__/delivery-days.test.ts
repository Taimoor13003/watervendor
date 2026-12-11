import { describe, expect, it } from 'vitest'
import { deliveryDaysFromRows, parseDeliveryDays } from '../delivery-days'

describe('delivery days', () => {
  it('merges every schedule row a customer has, in week order', () => {
    expect(deliveryDaysFromRows([{ isfriday: true }, { ismonday: true, issunday: null }])).toEqual(['monday', 'friday'])
    expect(deliveryDaysFromRows([])).toEqual([])
  })

  it('keeps only real weekdays from a request', () => {
    expect(parseDeliveryDays(['Saturday', 'monday', 'funday', 7])).toEqual(['monday', 'saturday'])
    expect(parseDeliveryDays('monday')).toEqual([])
    expect(parseDeliveryDays(undefined)).toEqual([])
  })
})
