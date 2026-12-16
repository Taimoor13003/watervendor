import { describe, expect, it } from 'vitest'
import { describeMonths, monthsBetween, PriceRun, summarizeRates } from '../rate-history'

const run = (price: number, from: string, to: string, orders: number): PriceRun => ({ price, from, to, orders })

describe('summarizeRates', () => {
  it('gives the last increase and the one before it', () => {
    const summary = summarizeRates([
      run(150, '2023-08-02', '2024-12-30', 77),
      run(170, '2025-01-06', '2026-03-30', 65),
      run(185, '2026-04-06', '2026-11-09', 32)
    ])
    expect(summary.lastIncrease).toEqual({ date: '2026-04-06', from: 170, to: 185 })
    expect(summary.previousIncrease).toEqual({ date: '2025-01-06', from: 150, to: 170 })
    expect(summary.reduced).toBeNull()
  })

  it('ignores a single order typed at the wrong price', () => {
    const summary = summarizeRates([
      run(200, '2025-01-01', '2026-03-30', 40),
      run(220, '2026-04-06', '2026-09-10', 20),
      run(150, '2026-09-11', '2026-09-11', 1),
      run(220, '2026-09-14', '2026-11-09', 10)
    ])
    expect(summary.lastIncrease).toEqual({ date: '2026-04-06', from: 200, to: 220 })
  })

  it('keeps a real reduction and reports it beside the last increase', () => {
    const summary = summarizeRates([
      run(150, '2023-01-01', '2024-01-01', 50),
      run(180, '2024-01-05', '2026-06-01', 90),
      run(160, '2026-06-08', '2026-11-01', 20)
    ])
    expect(summary.lastIncrease?.date).toBe('2024-01-05')
    expect(summary.reduced).toEqual({ date: '2026-06-08', from: 180, to: 160 })
  })

  it('handles a rate that never changed and a customer without orders', () => {
    expect(summarizeRates([run(200, '2025-01-01', '2026-01-01', 9)]).lastIncrease).toBeNull()
    expect(summarizeRates([])).toEqual({ lastIncrease: null, previousIncrease: null, reduced: null, lastPrice: null })
  })
})

describe('time since', () => {
  it('counts whole months and reads them as years and months', () => {
    expect(monthsBetween('2025-04-06', '2026-12-16')).toBe(20)
    expect(monthsBetween('2025-12-17', '2026-12-16')).toBe(11)
    expect([0, 1, 12, 18, 25].map(describeMonths)).toEqual(['Under 1 month', '1 month', '1 year', '1 year 6 months', '2 years 1 month'])
  })
})
