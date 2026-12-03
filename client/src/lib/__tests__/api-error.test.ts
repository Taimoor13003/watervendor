import { describe, expect, it } from 'vitest'
import { apiErrorMessage } from '../api-error'

const failed = (data: unknown) => ({ response: { data } })

describe('apiErrorMessage', () => {
  it("shows our API's error text", () => {
    expect(apiErrorMessage(failed({ error: 'Select at least one order' }), 'fallback')).toBe('Select at least one order')
  })

  it('prefers message over error, as Create Order did', () => {
    expect(apiErrorMessage(failed({ message: 'Failed to create order', error: 'raw database text' }), 'fallback')).toBe(
      'Failed to create order'
    )
  })

  it("falls back on Vercel's own error object instead of crashing the page", () => {
    const vercel = failed({ error: { code: '504', message: 'An error occurred with your deployment' } })
    expect(apiErrorMessage(vercel, 'Could not record the payment. Please try again.')).toBe(
      'Could not record the payment. Please try again.'
    )
  })

  it('falls back with no response (offline), a text body, or an empty error', () => {
    expect(apiErrorMessage(new Error('Network Error'), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(failed('An error occurred with your deployment'), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(failed({ error: '  ' }), 'fallback')).toBe('fallback')
    expect(apiErrorMessage(null, 'fallback')).toBe('fallback')
  })
})
