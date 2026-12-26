import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { listTrucks } from 'src/lib/delivery-trucks'
import { requireApiAuth } from 'src/lib/require-invoice-auth'

export type TruckCustomer = {
  customerid: number
  name: string
  accountno: string | null
  area: string | null
  address: string | null
  telephone: string | null
  bottles: number | null
  truckid: number | null
}

// Every open customer with the truck that serves them.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])

    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  if (!(await requireApiAuth(req, res))) return

  try {
    const [trucks, customers] = await Promise.all([
      listTrucks(),
      prisma.$queryRaw<TruckCustomer[]>`
        SELECT
          c.customerid,
          TRIM(CONCAT_WS(' ', NULLIF(TRIM(c.firstname), ''), NULLIF(TRIM(c.lastname), ''))) AS "name",
          c.accountno,
          COALESCE(NULLIF(TRIM(c.deliveryarea), ''), NULLIF(TRIM(c.areares), '')) AS "area",
          COALESCE(NULLIF(TRIM(c.addressres), ''), NULLIF(TRIM(c.addressoffice), '')) AS "address",
          COALESCE(NULLIF(TRIM(c.telephoneres), ''), NULLIF(TRIM(c.telephoneoffice), '')) AS "telephone",
          c.reqbottles AS "bottles",
          t.truckid
        FROM customer c
        LEFT JOIN customer_trucks t ON t.customerid = c.customerid
        WHERE COALESCE(c.isdeleted, false) = false
          AND c.accountclosedate IS NULL
          AND c.customerid IS NOT NULL
        ORDER BY "area" ASC NULLS LAST, "name" ASC, c.customerid ASC
      `
    ])

    return res.status(200).json({ trucks, customers })
  } catch (error) {
    console.error('Failed to load customers by truck:', error)

    return res.status(500).json({ error: 'Failed to load the customers by truck' })
  }
}
