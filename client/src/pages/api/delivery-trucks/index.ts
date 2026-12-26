import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { TRUCK_NAME_MAX } from 'src/lib/delivery-trucks'
import { requireApiAuth } from 'src/lib/require-invoice-auth'

// Adds a truck to the list on the customer form.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])

    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  if (!(await requireApiAuth(req, res))) return

  const name = String(req.body?.name ?? '').trim().replace(/\s+/g, ' ')
  if (!name) return res.status(400).json({ error: 'Enter the truck name or number' })
  if (name.length > TRUCK_NAME_MAX) {
    return res.status(400).json({ error: `The truck name can have up to ${TRUCK_NAME_MAX} letters` })
  }

  try {
    const existing = await prisma.delivery_trucks.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })
    if (existing) return res.status(409).json({ error: `${existing.name} is already in the list` })

    const truck = await prisma.delivery_trucks.create({ data: { name }, select: { id: true, name: true } })

    return res.status(201).json({ truck })
  } catch (error) {
    console.error('Failed to add delivery truck:', error)

    return res.status(500).json({ error: 'Failed to add the truck' })
  }
}
