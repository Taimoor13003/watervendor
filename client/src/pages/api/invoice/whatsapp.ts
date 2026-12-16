import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { requireInvoiceAuth } from 'src/lib/require-invoice-auth'
import { issueInvoiceNumber } from 'src/lib/invoice-numbering'
import { buildInvoiceWhatsAppMessage, buildWhatsAppLink, dueBillingPeriod, normalizeWhatsAppNumber } from 'src/lib/whatsapp'
import { createInvoiceLinkToken, requestOrigin } from 'src/lib/invoice-link'
import { parseDeposit } from 'src/lib/invoice-deposit'
import { parseInvoiceDate } from 'src/lib/invoice-date'
import { businessToday } from 'src/lib/calendar-date'

const parseCalendarDate = (value: unknown) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)

  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value
}

// Builds the WhatsApp message for one customer's bill. The totals are read back
// from the same data the printed invoice uses so the message can never disagree
// with the document it refers to.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])

    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  if (!(await requireInvoiceAuth(req, res))) return

  const customerId = Number(req.query.customerid)
  const rangeStart = parseCalendarDate(req.query.startdate)
  const rangeEnd = parseCalendarDate(req.query.enddate)
  // A new customer's bottle deposit ("bottles:rate") and the date to print on
  // the bill, both typed in on the invoice screen and not saved anywhere.
  const [depositBottles = '', depositRate = ''] = (typeof req.query.deposit === 'string' ? req.query.deposit : '').split(':')
  const deposit = parseDeposit(depositBottles, depositRate)
  const invoiceDate = parseInvoiceDate(req.query.invoicedate) || businessToday()

  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ error: 'A valid customer is required' })
  }

  if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) {
    return res.status(400).json({ error: 'A valid invoice date range is required' })
  }

  try {
    const rows = await prisma.$queryRaw<
      Array<{
        orderid: number
        invoiceday: string
        orderqty: number | null
        orderamount: number | null
        returnqty: number | null
        rate_per_bottle: number | null
        firstname: string | null
        middlename: string | null
        lastname: string | null
        accountno: string | null
        customertype: string | null
        telephoneres: string | null
        telephoneoffice: string | null
        ordertelephone: string | null
        email: string | null
      }>
    >`
      SELECT o.orderid, to_char(o.invoicedate, 'YYYY-MM-DD') AS "invoiceday", o.orderqty, o.orderamount, COALESCE(od.returnqty, 0) AS "returnqty",
             COALESCE(od.unitprice, c.rate_per_bottle) AS "rate_per_bottle",
             c.firstname, c.middlename, c.lastname, c.accountno, c.customertype,
             c.telephoneres, c.telephoneoffice, o.telephone AS "ordertelephone", c.email
      FROM orders o
      LEFT JOIN customer c ON c.customerid = o.customerid
      LEFT JOIN LATERAL (
        -- Sum every detail line: a few orders carry more than one, and taking
        -- only the newest under-reported the returned bottles.
        SELECT SUM(COALESCE(d.returnqty, 0))::int AS returnqty,
               (ARRAY_AGG(d.unitprice ORDER BY d.id DESC))[1] AS unitprice
        FROM order_details d WHERE d.orderid = o.orderid
      ) od ON true
      WHERE o.customerid = ${customerId}
        AND o.invoicedate >= ${rangeStart}::date
        AND o.invoicedate < (${rangeEnd}::date + INTERVAL '1 day')
        AND COALESCE(o.isdeleted, false) = false
        AND COALESCE(o.orderstatus, '') NOT IN ('Cancel', 'Canceled')
        -- Paid orders never appear on an invoice again (the desktop RMS rule).
        AND COALESCE(o.ispaymentreceived, false) = false
      ORDER BY o.invoicedate ASC, o.orderid ASC
    `

    if (!rows.length) {
      return res.status(404).json({ error: 'This customer has no unpaid orders in the selected date range.' })
    }

    const first = rows[0]
    const customerName = [first.firstname, first.middlename, first.lastname].filter(Boolean).join(' ') || null

    const bottlesDelivered = rows.reduce((sum, row) => sum + (row.orderqty || 0), 0)
    const bottlesReturned = rows.reduce((sum, row) => sum + (row.returnqty || 0), 0)
    const totalAmount = rows.reduce((sum, row) => {
      if (row.orderamount !== null && row.orderamount !== undefined) return sum + Number(row.orderamount)

      return sum + Number(row.orderqty || 0) * Number(row.rate_per_bottle || 0)
    }, 0)

    // The customer's "WhatsApp Number" field (telephoneoffice) is the one the
    // client wants invoices sent to. Other saved numbers are only a fallback,
    // and only when they are a real mobile number (landlines have no WhatsApp).
    const candidates = [first.telephoneoffice, first.telephoneres, first.ordertelephone].filter(
      (value): value is string => Boolean(value && value.trim())
    )
    const rawNumber = candidates.find(value => normalizeWhatsAppNumber(value)) || candidates[0] || null
    const whatsappNumber = normalizeWhatsAppNumber(rawNumber)

    const invoiceNumber = await issueInvoiceNumber({
      customerId,
      startDate: rangeStart,
      endDate: rangeEnd,
      orderIds: rows.map(row => row.orderid)
    })

    // A private, expiring link to exactly this bill (customer, period, invoice number).
    const origin = requestOrigin(req.headers)
    const invoiceNo = Number(/\d+$/.exec(invoiceNumber || '')?.[0]) || undefined
    const pdfUrl = origin
      ? `${origin}/api/invoice/share?t=${createInvoiceLinkToken({
          customerId,
          startDate: rangeStart,
          endDate: rangeEnd,
          invoiceNo,
          deposit: deposit || undefined,
          invoiceDate
        })}`
      : null

    // Name only the months still due, not the whole Sales Period: a customer
    // who paid September and October is billed for November alone.
    const billedRows = rows.filter(row => Number(row.orderqty || 0) > 0 || Number(row.orderamount || 0) > 0)
    const period = dueBillingPeriod(
      rangeStart,
      rangeEnd,
      // A visit that only collected empty bottles is not due, so it names no month.
      (billedRows.length ? billedRows : rows).map(row => row.invoiceday)
    )

    const message = buildInvoiceWhatsAppMessage({
      customerName,
      customerType: first.customertype,
      accountNo: first.accountno,
      invoiceNumber,
      period,
      bottlesDelivered,
      bottlesReturned,
      totalAmount,
      deposit,
      pdfUrl
    })

    return res.status(200).json({
      customerName,
      accountNo: first.accountno,
      storedNumber: rawNumber,
      whatsappNumber,
      message,
      pdfUrl,
      // The same bill can go by email (Outlook) instead of WhatsApp.
      email: first.email?.trim() || null,
      emailSubject: `Rivielle invoice ${invoiceNumber} (${period})`,
      link: whatsappNumber ? buildWhatsAppLink(whatsappNumber, message) : null
    })
  } catch (error) {
    console.error('Failed to prepare the WhatsApp invoice message:', error)

    return res.status(500).json({ error: 'Failed to prepare the WhatsApp message' })
  }
}
