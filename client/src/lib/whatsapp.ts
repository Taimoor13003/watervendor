import { InvoiceDeposit, depositTotal } from 'src/lib/invoice-deposit'

// Customer numbers are stored the way staff typed them ("0321-243-7500",
// "0300-9257897", "111-742-737"). WhatsApp needs digits in international form,
// so local Pakistani mobile numbers are converted and anything unrecognised is
// handed back for a human to correct rather than guessed at.
export const PAKISTAN_COUNTRY_CODE = '92'

export const normalizeWhatsAppNumber = (raw?: string | null): string | null => {
  if (!raw) return null

  const digits = String(raw).replace(/\D/g, '')
  if (!digits) return null

  // Already international, with or without a leading 00.
  if (digits.startsWith('0092')) return digits.slice(2)
  if (digits.startsWith(PAKISTAN_COUNTRY_CODE) && digits.length === 12) return digits

  // Local mobile: 03XXXXXXXXX -> 923XXXXXXXXX
  if (/^03\d{9}$/.test(digits)) return `${PAKISTAN_COUNTRY_CODE}${digits.slice(1)}`

  // Mobile written without the trunk zero: 3XXXXXXXXX
  if (/^3\d{9}$/.test(digits)) return `${PAKISTAN_COUNTRY_CODE}${digits}`

  // Landlines and UAN numbers have no reliable WhatsApp form.
  return null
}

export const buildWhatsAppLink = (number: string, message: string) =>
  `https://wa.me/${number}?text=${encodeURIComponent(message)}`

// On a computer the client works in a logged-in WhatsApp Web tab; wa.me would
// stop on a "continue to chat" page first, so go straight to WhatsApp Web there.
export const buildWhatsAppWebLink = (number: string, message: string) =>
  `https://web.whatsapp.com/send?phone=${number}&text=${encodeURIComponent(message)}`

// Browser only. Phones open the WhatsApp app; computers reuse one WhatsApp Web
// tab, so sending a run of bills does not pile up a tab per customer. Must be
// called straight from a click, or the browser blocks the new tab.
export const openWhatsAppChat = (number: string, message: string) => {
  const isPhone = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  if (isPhone) {
    window.open(buildWhatsAppLink(number, message), '_blank', 'noopener,noreferrer')
  } else {
    window.open(buildWhatsAppWebLink(number, message), 'rivielle-whatsapp')
  }
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

const displayDay = (day: string) => day.split('-').reverse().join('/')

// The bill period the message names. Months the customer has already paid
// must not be mentioned. When the unpaid months follow each other the period
// is one date range, from the start of the first to the end of the last, kept
// inside the Sales Period the staff picked. When a month in between is not due
// (September and November unpaid, October paid) a range would cover it, so the
// unpaid months are named instead. Dates are calendar days as YYYY-MM-DD.
export const dueBillingPeriod = (rangeStart: string, rangeEnd: string, unpaidDays: string[]) => {
  const months = Array.from(new Set(unpaidDays.map(day => day.slice(0, 7)))).sort()
  const monthIndex = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1
  const firstMonth = months[0]
  const lastMonth = months[months.length - 1]

  if (monthIndex(lastMonth) - monthIndex(firstMonth) >= months.length) {
    const names = months.map(value => `${MONTH_NAMES[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}`)

    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  }

  const monthStart = `${firstMonth}-01`
  const [year, month] = lastMonth.split('-').map(Number)
  const monthEnd = `${lastMonth}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`
  const from = monthStart > rangeStart ? monthStart : rangeStart
  const to = monthEnd < rangeEnd ? monthEnd : rangeEnd

  return `${displayDay(from)} to ${displayDay(to)}`
}

// "Dear" is only for people; a company is addressed by its name alone. A customer
// is a person when their type is Home (or was never filled in), unless the name
// itself is a company's: some companies are saved as Home.
const isCorporateCustomer = (customerName?: string | null, customerType?: string | null) =>
  /\b(pvt|ltd|limited|llc|inc|corp|corporation)\b/i.test(customerName ?? '') ||
  Boolean(customerType?.trim() && !/^(home|house|residen)/i.test(customerType.trim()))

export type InvoiceMessageInput = {
  customerName?: string | null
  customerType?: string | null
  accountNo?: string | null
  invoiceNumber: string
  period: string
  bottlesDelivered: number
  bottlesReturned: number
  totalAmount: number
  // A new customer's refundable bottle deposit, added to the amount due.
  deposit?: InvoiceDeposit | null
  pdfUrl?: string | null
}

export const buildInvoiceWhatsAppMessage = ({
  customerName,
  customerType,
  accountNo,
  invoiceNumber,
  period,
  bottlesDelivered,
  bottlesReturned,
  totalAmount,
  deposit,
  pdfUrl
}: InvoiceMessageInput) => {
  const salutation = isCorporateCustomer(customerName, customerType) ? '' : 'Dear '
  const greeting = customerName ? `${salutation}${customerName},` : 'Dear customer,'
  const rupees = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const depositAmount = deposit ? depositTotal(deposit) : 0

  return [
    greeting,
    '',
    `Please find your water bill for ${period}.`,
    '',
    `Invoice No: ${invoiceNumber}`,
    accountNo ? `Account No: ${accountNo}` : null,
    `Bottles delivered: ${bottlesDelivered}`,
    `Bottles returned: ${bottlesReturned}`,
    deposit ? `Water bill: Rs ${rupees(totalAmount)}` : null,
    deposit
      ? `Bottle deposit (fully refundable): ${deposit.bottles} x Rs ${rupees(deposit.rate)} = Rs ${rupees(depositAmount)}`
      : null,
    `Total amount due: Rs ${rupees(totalAmount + depositAmount)}`,
    pdfUrl ? '' : null,
    pdfUrl ? `Download your invoice (PDF): ${pdfUrl}` : null,
    '',
    'Thank you for your business.',
    'Rivielle - The Premium Drinking Water'
  ]
    .filter(line => line !== null)
    .join('\n')
}
