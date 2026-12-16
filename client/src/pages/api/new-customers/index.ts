import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { requireApiAuth } from 'src/lib/require-invoice-auth'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (value: unknown): value is string =>
  typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value)

// Customers whose first order falls in the period. The first order is the start
// date: the RMS "date first contacted" is empty for nearly every customer.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])

    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  if (!(await requireApiAuth(req, res))) return

  const { from, to } = req.query
  if (!isDay(from) || !isDay(to) || from > to) {
    return res.status(400).json({ error: 'Choose a valid period, with From on or before To' })
  }

  try {
    const rows = await prisma.$queryRaw<
      Array<{
        customerid: number
        listed: boolean
        firstname: string | null
        middlename: string | null
        lastname: string | null
        accountno: string | null
        customertype: string | null
        deliveryarea: string | null
        rate: number | null
        startdate: string
      }>
    >`
      WITH starts AS (
        SELECT customerid, MIN(COALESCE(invoicedate, deliverydate, orderdate))::date AS startdate
        FROM orders
        WHERE customerid IS NOT NULL
          AND COALESCE(isdeleted, false) = false
          AND COALESCE(orderstatus, '') NOT IN ('Cancel', 'Canceled')
        GROUP BY customerid
      )
      SELECT s.customerid, c.customerid IS NOT NULL AS "listed",
             c.firstname, c.middlename, c.lastname, c.accountno, c.customertype, c.deliveryarea,
             c.rate_per_bottle AS "rate", to_char(s.startdate, 'YYYY-MM-DD') AS "startdate"
      FROM starts s
      LEFT JOIN customer c ON c.customerid = s.customerid AND COALESCE(c.isdeleted, false) = false
      WHERE s.startdate BETWEEN ${from}::date AND ${to}::date
      ORDER BY s.startdate ASC, s.customerid ASC
    `

    return res.status(200).json({
      result: rows
        .filter(row => row.listed)
        .map(({ listed, firstname, middlename, lastname, ...row }) => ({
          ...row,
          name: [firstname, middlename, lastname].filter(Boolean).join(' ').trim()
        })),
      // Started in the period but since removed from the customer list, so there
      // is no name to show; counted so the total is not quietly too low.
      removed: rows.filter(row => !row.listed).length
    })
  } catch (error) {
    console.error('Failed to load new customers:', error)

    return res.status(500).json({ error: 'Failed to load the new customers' })
  }
}
