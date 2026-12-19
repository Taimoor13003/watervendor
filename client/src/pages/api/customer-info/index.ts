import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const customerId = Number(req.query.id)
    const rowId = Number(req.query.rowid)

    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ message: 'Customer ID is required' })
    }

    // customerid is not unique in the imported data, so a plain findFirst could
    // pick a deleted or older copy of the customer, with no rate or address.
    // Take the exact row picked in the list when it is given, else the newest
    // live row with that number.
    const notDeleted = { OR: [{ isdeleted: false }, { isdeleted: null }] }
    const select = {
      paymentmode: true,
      addressres: true,
      rate_per_bottle: true,
      telephoneres: true
    }

    const customer =
      (Number.isInteger(rowId) && rowId > 0
        ? await prisma.customer.findFirst({ where: { id: rowId, customerid: customerId, ...notDeleted }, select })
        : null) ??
      (await prisma.customer.findFirst({
        where: { customerid: customerId, ...notDeleted },
        orderBy: { id: 'desc' },
        select
      }))

    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' })
    }

    res.status(200).json(customer)
  } catch (error: any) {
    console.error('Failed to fetch customer info:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}
