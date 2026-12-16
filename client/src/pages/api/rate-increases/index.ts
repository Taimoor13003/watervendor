import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { requireApiAuth } from 'src/lib/require-invoice-auth'
import { PriceRun, summarizeRates } from 'src/lib/rate-history'

type RunRow = { customerid: number; price: number; from: string; to: string; orders: number }

// One line per customer: today's rate and when it last went up.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])

    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  if (!(await requireApiAuth(req, res))) return

  try {
    const [customers, runs] = await Promise.all([
      prisma.customer.findMany({
        where: { OR: [{ isdeleted: false }, { isdeleted: null }] },
        select: { customerid: true, firstname: true, middlename: true, lastname: true, accountno: true, rate_per_bottle: true }
      }),
      // Each customer's orders by day, folded into stretches at the same price.
      // Free bottles and visits that only collected empties say nothing of the rate.
      //
      // This must stay one pass over orders. The amount is always price x quantity,
      // so order_details is not needed, and the "+ 0" keeps the planner off the
      // customerid index: with both, 127k single-row lookups ran past Vercel's 10 s.
      prisma.$queryRaw<RunRow[]>`
        WITH priced AS MATERIALIZED (
          SELECT o.customerid, o.orderid, (o.orderamount / o.orderqty)::int AS unitprice,
                 COALESCE(o.invoicedate, o.deliverydate, o.orderdate)::date AS day
          FROM orders o
          JOIN customer c ON c.customerid = o.customerid + 0
          WHERE COALESCE(o.isdeleted, false) = false
            AND COALESCE(c.isdeleted, false) = false
            AND COALESCE(o.orderstatus, '') NOT IN ('Cancel', 'Canceled')
            AND COALESCE(o.invoicedate, o.deliverydate, o.orderdate) IS NOT NULL
            AND o.orderamount > 0
            AND o.orderqty > 0
        ), marked AS (
          SELECT *, CASE WHEN unitprice = LAG(unitprice) OVER w THEN 0 ELSE 1 END AS changed
          FROM priced
          WINDOW w AS (PARTITION BY customerid ORDER BY day, orderid)
        ), stretches AS (
          SELECT *, SUM(changed) OVER (PARTITION BY customerid ORDER BY day, orderid ROWS UNBOUNDED PRECEDING) AS stretch
          FROM marked
        )
        SELECT customerid, MIN(unitprice)::int AS "price", COUNT(*)::int AS "orders",
               to_char(MIN(day), 'YYYY-MM-DD') AS "from", to_char(MAX(day), 'YYYY-MM-DD') AS "to"
        FROM stretches
        GROUP BY customerid, stretch
        ORDER BY customerid, stretch
      `
    ])

    const runsByCustomer = new Map<number, PriceRun[]>()
    for (const { customerid, ...run } of runs) {
      const list = runsByCustomer.get(customerid)
      if (list) list.push(run)
      else runsByCustomer.set(customerid, [run])
    }

    const result = customers.map(customer => {
      const history = runsByCustomer.get(customer.customerid as number) ?? []

      return {
        customerid: customer.customerid,
        name: [customer.firstname, customer.middlename, customer.lastname].filter(Boolean).join(' ').trim(),
        accountno: customer.accountno,
        rate: customer.rate_per_bottle,
        firstOrder: history[0]?.from ?? null,
        lastOrder: history[history.length - 1]?.to ?? null,
        ...summarizeRates(history)
      }
    })

    return res.status(200).json({ result })
  } catch (error) {
    console.error('Failed to load rate increases:', error)

    return res.status(500).json({ error: 'Failed to load the rate increases' })
  }
}
