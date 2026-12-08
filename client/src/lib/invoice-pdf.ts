import { promises as fs } from 'fs'
import path from 'path'
import { jsPDF } from 'jspdf'
import { Prisma } from '@prisma/client'
import prisma from 'src/lib/prisma'
import { issueInvoiceNumbers } from 'src/lib/invoice-numbering'
import { InvoiceDeposit, depositTotal } from 'src/lib/invoice-deposit'
import { formatInvoiceDate } from 'src/lib/invoice-date'
import { businessToday } from 'src/lib/calendar-date'

// One PDF for both the in-app Download button and the link sent to customers on
// WhatsApp, laid out like the printed invoice (and the desktop RMS invoice).

export type InvoiceRow = {
  customerid: number
  orderid: number
  InvoiceDate: Date
  returnqty: number
  rate_per_bottle: number
  firstname: string | null
  lastname: string | null
  addressres: string | null
  telephoneres: string | null
  telephoneoffice: string | null
  accountno: string | null
  orderqty: number | null
  orderamount: number | null
  ispaymentreceived: boolean
}

// Columns shared by every invoice query; the callers add their own filters.
const invoiceRowsWhere = (where: Prisma.Sql) => prisma.$queryRaw<InvoiceRow[]>`
  SELECT o.customerid, o.orderid, o.invoicedate AS "InvoiceDate", COALESCE(od.returnqty, 0) AS "returnqty",
         COALESCE(od.unitprice, CASE WHEN o.orderqty > 0 THEN o.orderamount / o.orderqty ELSE NULL END, c.rate_per_bottle) AS "rate_per_bottle",
         c.firstname, c.lastname, NULLIF(TRIM(BOTH E' \n\t' FROM replace(c.addressres, E'\r', '')), '') AS "addressres", c.telephoneres, c.telephoneoffice,
         c.accountno, o.orderqty, o.orderamount, COALESCE(o.ispaymentreceived, false) AS "ispaymentreceived"
  FROM orders o
  LEFT JOIN customer c ON c.customerid = o.customerid
  LEFT JOIN LATERAL (
    -- Sum every detail line: a few orders carry more than one, and taking
    -- only the newest under-reported the returned bottles.
    SELECT SUM(COALESCE(d.returnqty, 0))::int AS returnqty,
           (ARRAY_AGG(d.unitprice ORDER BY d.id DESC))[1] AS unitprice
    FROM order_details d WHERE d.orderid = o.orderid
  ) od ON true
  WHERE COALESCE(o.isdeleted, false) = false
    AND COALESCE(o.orderstatus, '') NOT IN ('Cancel', 'Canceled')
    AND ${where}
  ORDER BY o.customerid, o.invoicedate, o.orderid
`

export const loadInvoiceRows = (customerIds: number[], startDate: string, endDate: string) =>
  invoiceRowsWhere(Prisma.sql`
    o.customerid IN (${Prisma.join(customerIds)})
    AND o.invoicedate >= ${startDate}::date
    AND o.invoicedate < (${endDate}::date + INTERVAL '1 day')
    -- Paid orders never appear on an invoice again (the desktop RMS rule).
    AND COALESCE(o.ispaymentreceived, false) = false
  `)

// The bill a customer was actually sent: the orders behind its invoice number,
// paid or not. A WhatsApp link has to keep opening after the customer pays;
// showing only unpaid orders turned it into an error page. Links sent before
// they carried the number use the latest number issued for the period. Falls
// back to the unpaid orders when no number was ever issued.
export const loadSentInvoiceRows = async (customerId: number, startDate: string, endDate: string, invoiceNo?: number) => {
  let orderIds: number[] = []
  try {
    const [latest] = invoiceNo
      ? await prisma.$queryRaw<Array<{ orderids: number[] }>>`
          SELECT orderids FROM customer_invoice_numbers
          WHERE invoiceno = ${invoiceNo} AND customerid = ${customerId}
        `
      : await prisma.$queryRaw<Array<{ orderids: number[] }>>`
          SELECT orderids FROM customer_invoice_numbers
          WHERE customerid = ${customerId} AND startdate = ${startDate}::date AND enddate = ${endDate}::date
          ORDER BY id DESC
          LIMIT 1
        `
    orderIds = (latest?.orderids || []).map(Number)
  } catch {
    // The numbers table is created on first use; without it there is no sent bill to find.
  }

  const rows = orderIds.length
    ? await invoiceRowsWhere(Prisma.sql`o.customerid = ${customerId} AND o.orderid IN (${Prisma.join(orderIds)})`)
    : []

  return rows.length ? rows : loadInvoiceRows([customerId], startDate, endDate)
}

const LOGOS = {
  iso: { file: 'iso-22000.jpg', ratio: 356 / 600 },
  rivielle: { file: 'rivielle.jpg', ratio: 319 / 729 },
  standards: { file: 'pakistan-standards.jpg', ratio: 299 / 600 }
}

type Logos = Partial<Record<keyof typeof LOGOS, string>>

// Logos are read from /public on disk and, where the server bundle does not
// include /public (Vercel), fetched from the site itself. A missing logo leaves
// a gap rather than failing the invoice.
const loadLogos = async (origin?: string): Promise<Logos> => {
  const entries = await Promise.all(
    (Object.keys(LOGOS) as Array<keyof typeof LOGOS>).map(async key => {
      const file = LOGOS[key].file
      try {
        const bytes = await fs.readFile(path.join(process.cwd(), 'public', 'images', 'invoice', file))

        return [key, `data:image/jpeg;base64,${bytes.toString('base64')}`] as const
      } catch {
        if (!origin) return [key, undefined] as const
        try {
          const response = await fetch(`${origin}/images/invoice/${file}`)
          if (!response.ok) return [key, undefined] as const
          const bytes = Buffer.from(await response.arrayBuffer())

          return [key, `data:image/jpeg;base64,${bytes.toString('base64')}`] as const
        } catch {
          return [key, undefined] as const
        }
      }
    })
  )

  return Object.fromEntries(entries.filter(([, value]) => value)) as Logos
}

const formatDate = (value: Date) => value.toISOString().slice(0, 10).split('-').reverse().join('/')
const amountFor = (row: InvoiceRow) =>
  Number(row.orderamount ?? Number(row.orderqty || 0) * Number(row.rate_per_bottle || 0))
const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// What the invoice screen adds to a bill without saving it: a new customer's
// bottle deposit (by customer id) and the date printed on the invoice, which is
// today in Pakistan when none was picked.
export type InvoicePdfOptions = { deposits?: Record<string, InvoiceDeposit>; invoiceDate?: string | null }

const FOOTER = 'Plot # C-3-28 Block-B Korangi Industrial Area, Karachi. Cell: 0300-2734089 - 0332-4422385 Ph: 021-3515-1000'

// Returns the PDF and a file name: the invoice number for one customer,
// "Invoices.pdf" for several.
export const buildInvoicePdf = async (
  rows: InvoiceRow[],
  startDate: string,
  endDate: string,
  origin?: string,
  { deposits = {}, invoiceDate }: InvoicePdfOptions = {}
) => {
  const dateLine = `Date: ${formatInvoiceDate(invoiceDate || businessToday())}`
  const [logos, invoiceNumbers] = await Promise.all([loadLogos(origin), issueInvoiceNumbers(rows, startDate, endDate)])
  const customerCount = new Set(rows.map(row => row.customerid)).size
  const fileName = customerCount === 1 ? `${invoiceNumbers[String(rows[0].customerid)]}.pdf` : 'Invoices.pdf'
  const grouped = rows.reduce<Record<number, InvoiceRow[]>>((result, row) => {
    ;(result[row.customerid] ||= []).push(row)

    return result
  }, {})

  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 14
  const right = pageWidth - margin

  // Column right edges for the numbers, like the printed table.
  const col = { date: margin + 3, delivered: 92, returned: 140, rate: 166, total: right - 3 }

  const drawFooter = () => {
    pdf.setFillColor(220, 240, 251)
    pdf.rect(0, pageHeight - 10, pageWidth, 10, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8)
    pdf.setTextColor(0, 0, 0)
    pdf.text(FOOTER, pageWidth / 2, pageHeight - 4, { align: 'center' })
  }

  const drawTableHeader = (y: number) => {
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9)
    pdf.text('Invoice Date', col.date, y)
    pdf.text('Bottles Delivered', col.delivered, y, { align: 'right' })
    pdf.text('Bottles Returned', col.returned, y, { align: 'right' })
    pdf.text('Rate', col.rate, y, { align: 'right' })
    pdf.text('Total', col.total, y, { align: 'right' })
    pdf.setLineWidth(0.5)
    pdf.line(margin, y + 2, right, y + 2)

    return y + 7
  }

  Object.values(grouped).forEach((invoiceRows, invoiceIndex) => {
    if (invoiceIndex > 0) pdf.addPage()
    const first = invoiceRows[0]
    const invoiceNumber = invoiceNumbers[String(first.customerid)]
    pdf.setTextColor(0, 0, 0)

    // Header: certification marks either side of the Rivielle logo.
    if (logos.iso) pdf.addImage(logos.iso, 'JPEG', margin, 12, 34, 34 * LOGOS.iso.ratio)
    if (logos.rivielle) pdf.addImage(logos.rivielle, 'JPEG', pageWidth / 2 - 30, 8, 60, 60 * LOGOS.rivielle.ratio)
    if (logos.standards) pdf.addImage(logos.standards, 'JPEG', right - 40, 12, 40, 40 * LOGOS.standards.ratio)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.text('Rivielle.org', pageWidth / 2, 39, { align: 'center' })

    // Customer block.
    let y = 50
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(12)
    pdf.text([first.firstname, first.lastname].filter(Boolean).join(' ') || '-', margin, y)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    const addressLines = (first.addressres || '-')
      .split('\n')
      .flatMap(line => pdf.splitTextToSize(line.trim(), pageWidth - margin * 2) as string[])
    addressLines.forEach(line => {
      y += 5
      pdf.text(line, margin, y)
    })

    y += 9
    pdf.setFont('helvetica', 'bold')
    pdf.text(dateLine, margin, y)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    y += 5
    pdf.text(`Account #: ${first.accountno || '-'}`, margin, y)
    y += 4.5
    pdf.text(`Invoice #: ${invoiceNumber}`, margin, y)

    // Boxed title.
    y += 5
    pdf.setLineWidth(0.3)
    pdf.rect(margin, y, right - margin, 9)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.text('INVOICE DETAILS', pageWidth / 2, y + 6, { align: 'center', charSpace: 1.5 })
    y = drawTableHeader(y + 16)

    let totalDelivered = 0
    let totalReturned = 0
    let totalAmount = 0
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    invoiceRows.forEach(row => {
      if (y > pageHeight - 40) {
        drawFooter()
        pdf.addPage()
        y = drawTableHeader(20)
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(10)
      }
      const amount = amountFor(row)
      totalDelivered += Number(row.orderqty || 0)
      totalReturned += Number(row.returnqty || 0)
      totalAmount += amount
      pdf.text(formatDate(new Date(row.InvoiceDate)), col.date, y)
      pdf.text(String(row.orderqty || 0), col.delivered, y, { align: 'right' })
      pdf.text(String(row.returnqty || 0), col.returned, y, { align: 'right' })
      pdf.text(money(Number(row.rate_per_bottle || 0)), col.rate, y, { align: 'right' })
      pdf.text(money(amount), col.total, y, { align: 'right' })
      y += 6
    })

    // TOTAL row, ruled above and below.
    pdf.setLineWidth(0.6)
    pdf.line(margin, y - 3.5, right, y - 3.5)
    y += 2
    pdf.setFont('helvetica', 'bold')
    pdf.text('TOTAL', col.date, y)
    pdf.text(String(totalDelivered), col.delivered, y, { align: 'right' })
    pdf.text(String(totalReturned), col.returned, y, { align: 'right' })
    pdf.text(money(totalAmount), col.total, y, { align: 'right' })
    pdf.line(margin, y + 3, right, y + 3)

    // A new customer's bottle deposit, under the water bill, as on the printed
    // invoice (InvoiceDepositSection).
    const deposit = deposits[String(first.customerid)]
    if (deposit) {
      if (y > pageHeight - 70) {
        drawFooter()
        pdf.addPage()
        y = 10
      }
      y += 10
      pdf.setLineWidth(0.3)
      pdf.rect(margin, y, right - margin, 9)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(10)
      pdf.text('DEPOSIT DETAILS', pageWidth / 2, y + 6, { align: 'center', charSpace: 1.5 })
      y += 16
      pdf.setFontSize(9)
      pdf.text('Description', col.date, y)
      pdf.text('No. of Bottles', col.returned, y, { align: 'right' })
      pdf.text('Rate', col.rate, y, { align: 'right' })
      pdf.text('Total', col.total, y, { align: 'right' })
      pdf.setLineWidth(0.5)
      pdf.line(margin, y + 2, right, y + 2)
      y += 7
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(10)
      pdf.text('Bottle deposit', col.date, y)
      pdf.text(String(deposit.bottles), col.returned, y, { align: 'right' })
      pdf.text(money(deposit.rate), col.rate, y, { align: 'right' })
      pdf.text(money(depositTotal(deposit)), col.total, y, { align: 'right' })
      y += 6
      pdf.setLineWidth(0.6)
      pdf.line(margin, y - 3.5, right, y - 3.5)
      y += 2
      pdf.setFont('helvetica', 'bold')
      pdf.text('TOTAL DEPOSIT', col.date, y)
      pdf.text(String(deposit.bottles), col.returned, y, { align: 'right' })
      pdf.text(money(depositTotal(deposit)), col.total, y, { align: 'right' })
      pdf.line(margin, y + 3, right, y + 3)
      y += 8
      pdf.setFont('helvetica', 'italic')
      pdf.text('Total deposit is fully refundable.', margin, y)
    }

    // A bill reopened from its WhatsApp link after the customer paid it.
    const paid = invoiceRows.every(row => row.ispaymentreceived)

    // "Total amount due is Rs.3,740.00 only." with the amount in bold. With a
    // deposit the amount includes it and the line says how it adds up.
    y += deposit ? 9 : 11
    pdf.setFont('helvetica', 'normal')
    const lead = paid ? 'Total amount paid is Rs.' : 'Total amount due is Rs.'
    const amountDue = money(totalAmount + (deposit ? depositTotal(deposit) : 0))
    pdf.text(lead, margin, y)
    let x = margin + pdf.getTextWidth(lead) + 0.3
    pdf.setFont('helvetica', 'bold')
    pdf.text(amountDue, x, y)
    x += pdf.getTextWidth(amountDue)
    pdf.setFont('helvetica', 'normal')
    pdf.text(
      deposit
        ? ` only (water Rs.${money(totalAmount)} + refundable deposit Rs.${money(depositTotal(deposit))}).`
        : ' only.',
      x,
      y
    )
    pdf.text('Thank you.', margin, y + 9)
    if (paid) {
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(22)
      pdf.setTextColor(0, 128, 0)
      pdf.text('PAID', right, y + 4, { align: 'right' })
      pdf.setTextColor(0, 0, 0)
    }

    drawFooter()
  })

  return { bytes: Buffer.from(pdf.output('arraybuffer')), fileName }
}
