import { describe, expect, it } from 'vitest'
import { depositTotal, depositsFromParam, depositsToParam, parseDeposit } from '../invoice-deposit'

describe('parseDeposit', () => {
  it('takes whole bottles and a rupee rate', () => {
    expect(parseDeposit('2', '1500')).toEqual({ bottles: 2, rate: 1500 })
    expect(parseDeposit(' 3 ', '1,250.50')).toEqual({ bottles: 3, rate: 1250.5 })
  })

  it('is no deposit when a box is empty, zero or not a number', () => {
    expect(parseDeposit('', '1500')).toBeNull()
    expect(parseDeposit('2', '')).toBeNull()
    expect(parseDeposit('0', '1500')).toBeNull()
    expect(parseDeposit('2', '0')).toBeNull()
    expect(parseDeposit('1.5', '1500')).toBeNull()
    expect(parseDeposit('-2', '1500')).toBeNull()
    expect(parseDeposit('2', 'abc')).toBeNull()
  })
})

describe('depositTotal', () => {
  it('is bottles times rate, to the paisa', () => {
    expect(depositTotal({ bottles: 2, rate: 1500 })).toBe(3000)
    expect(depositTotal({ bottles: 3, rate: 0.1 })).toBe(0.3)
  })
})

describe('deposits in the print URL', () => {
  it('round-trips per customer and leaves out customers without one', () => {
    const param = depositsToParam({ '905': { bottles: 2, rate: 1500 }, '1723': null, '88': { bottles: 1, rate: 999.5 } })
    // Numeric keys come out in ascending order; the print page doesn't care.
    expect(param).toBe('88:1:999.5,905:2:1500')
    expect(depositsFromParam(param)).toEqual({ '905': { bottles: 2, rate: 1500 }, '88': { bottles: 1, rate: 999.5 } })
  })

  it('ignores a missing or garbled parameter', () => {
    expect(depositsFromParam(null)).toEqual({})
    expect(depositsFromParam('')).toEqual({})
    expect(depositsFromParam('905:x:1500,abc:1:100,77:1:100:9,12:2:300')).toEqual({ '12': { bottles: 2, rate: 300 } })
  })
})
