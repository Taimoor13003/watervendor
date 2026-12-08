import { describe, expect, it } from 'vitest'
import { buildMailtoLink, buildOutlookWebLink, isEmailList } from '../invoice-email'

describe('invoice email', () => {
  it('accepts one or several addresses', () => {
    expect(isEmailList('accounts@example.com')).toBe(true)
    expect(isEmailList('a@example.com; b@example.pk')).toBe(true)
    expect(isEmailList('a@example.com, b@example.pk')).toBe(true)
  })

  it('refuses an empty or malformed address', () => {
    expect(isEmailList('')).toBe(false)
    expect(isEmailList('accounts@example')).toBe(false)
    expect(isEmailList('a@example.com; not an email')).toBe(false)
  })

  it('fills in Outlook with the address, subject and the bill on separate lines', () => {
    const link = buildMailtoLink('a@example.com; b@example.pk', 'Rivielle invoice RI-1', 'Dear Ali,\n\nTotal: Rs 1,600.00 & more')
    expect(link).toBe(
      'mailto:a%40example.com,b%40example.pk?subject=Rivielle%20invoice%20RI-1&body=Dear%20Ali%2C%0D%0A%0D%0ATotal%3A%20Rs%201%2C600.00%20%26%20more'
    )
  })

  it('opens Outlook on the web with the same email', () => {
    const link = buildOutlookWebLink('a@example.com, b@example.pk', 'Invoice', 'Hi\nthere')
    expect(link).toBe(
      'https://outlook.office.com/mail/deeplink/compose?to=a%40example.com%3Bb%40example.pk&subject=Invoice&body=Hi%0Athere'
    )
  })
})
