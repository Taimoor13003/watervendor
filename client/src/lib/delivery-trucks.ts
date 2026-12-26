import type { Prisma } from '@prisma/client'
import prisma from 'src/lib/prisma'

export type DeliveryTruck = { id: number; name: string }

export const TRUCK_NAME_MAX = 50

export const listTrucks = async (): Promise<DeliveryTruck[]> => {
  const trucks = await prisma.delivery_trucks.findMany({ select: { id: true, name: true } })

  // Truck 2 before Truck 10.
  return trucks.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }))
}

/** The form sends '' for a customer without a truck. */
export const parseTruckId = (value: unknown): number | null => {
  const id = Number(value)

  return Number.isInteger(id) && id > 0 ? id : null
}

export const saveCustomerTruck = async (tx: Prisma.TransactionClient, customerid: number, truckid: number | null) => {
  if (truckid === null) {
    await tx.customer_trucks.deleteMany({ where: { customerid } })
  } else {
    await tx.customer_trucks.upsert({ where: { customerid }, create: { customerid, truckid }, update: { truckid } })
  }
}
