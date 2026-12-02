import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { requireApiAuth } from 'src/lib/require-invoice-auth'

// Monthly billing list: one line per customer per month with what that month's
// orders were billed, how much of it is already marked paid, and what is still
// owed. Months go by invoice date, the same date the customer invoice uses.
//
// "Billed" counts every valid order in the month, paid or not, so a month's
// figure stays the same after the customer pays.

const MONTH = /^(\d{4})-(\d{2})$/
const MAX_MONTHS = 12

const parseMonth = (value: unknown) => {
  if (typeof value !== 'string') return null
  const match = MONTH.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null

  return { year, month, start: `${match[1]}-${match[2]}-01` }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])

    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  if (!(await requireApiAuth(req, res))) return

  const from = parseMonth(req.query.from)
  const to = parseMonth(req.query.to)

  if (!from || !to) {
    return res.status(400).json({ error: 'From and To must be months in the form yyyy-mm' })
  }

  const monthCount = (to.year - from.year) * 12 + (to.month - from.month) + 1
  if (monthCount < 1) {
    return res.status(400).json({ error: 'From month must be on or before To month' })
  }
  if (monthCount > MAX_MONTHS) {
    return res.status(400).json({ error: `Choose at most ${MAX_MONTHS} months at a time` })
  }

  try {
    const rows = await prisma.$queryRaw<
      Array<{
        customerid: number
        firstname: string | null
        middlename: string | null
        lastname: string | null
        accountno: string | null
        paymentmode: string | null
        month: string
        orders: number
        bottles: number
        billed: number
        received: number
      }>
    >`
      SELECT c.customerid, c.firstname, c.middlename, c.lastname, c.accountno, c.paymentmode,
             to_char(date_trunc('month', o.invoicedate), 'YYYY-MM') AS "month",
             COUNT(*)::int AS "orders",
             COALESCE(SUM(COALESCE(o.orderqty, 0)), 0)::int AS "bottles",
             COALESCE(SUM(COALESCE(o.orderamount, 0)), 0)::int AS "billed",
             COALESCE(SUM(CASE WHEN COALESCE(o.ispaymentreceived, false) THEN COALESCE(o.orderamount, 0) ELSE 0 END), 0)::int AS "received"
      FROM orders o
      JOIN customer c ON c.customerid = o.customerid
      WHERE COALESCE(o.isdeleted, false) = false
        AND COALESCE(o.orderstatus, '') NOT IN ('Cancel', 'Canceled')
        AND o.invoicedate >= ${from.start}::date
        AND o.invoicedate < (${to.start}::date + INTERVAL '1 month')
        AND COALESCE(c.isdeleted, false) = false
      GROUP BY c.customerid, c.firstname, c.middlename, c.lastname, c.accountno, c.paymentmode,
               date_trunc('month', o.invoicedate)
      HAVING COALESCE(SUM(COALESCE(o.orderamount, 0)), 0) <> 0
    `

    const result = rows.map(row => ({
      customerid: Number(row.customerid),
      name: [row.firstname, row.middlename, row.lastname].filter(Boolean).join(' ').trim(),
      accountno: row.accountno,
      paymentmode: row.paymentmode,
      month: row.month,
      orders: Number(row.orders),
      bottles: Number(row.bottles),
      billed: Number(row.billed),
      received: Number(row.received),
      balance: Number(row.billed) - Number(row.received)
    }))

    return res.status(200).json({ result })
  } catch (error) {
    console.error('Failed to load monthly billing:', error)

    return res.status(500).json({ error: 'Failed to load monthly billing' })
  }
}
