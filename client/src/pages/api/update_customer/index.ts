import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { parseDeliveryDays, saveDeliveryDays } from 'src/lib/delivery-days'
import { parseTruckId, saveCustomerTruck } from 'src/lib/delivery-trucks'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'PUT') {
    res.setHeader('Allow', ['PUT'])
    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  try {
    const { customerid, ...data } = req.body;

    const idValue = customerid ?? data.customerid;
    const numericCustomerId = Number(idValue);

    if (Number.isNaN(numericCustomerId)) {
      return res.status(400).json({ error: 'Customer ID is required' });
    }

    const {
      id,
      delivery_person,
      reqbottles,
      depositamount,
      tax,
      rate_per_bottle,
      notes,
      // client-only helper object, not a DB column
      delivery_person_obj,
      // saved to customer_trucks below, not a customer column
      truckid,
      // saved to customer_schedule below, not a customer column
      deliverydays,
      ...restData
    } = data;

    const toNumberOrNull = (value: any) => {
      if (value === '' || value === null || value === undefined) return null;
      const num = Number(value);
      return Number.isNaN(num) ? null : num;
    };

    const updatedCustomer = await prisma.$transaction(async tx => {
      const customer = await tx.customer.update({
        // Use primary key for update (Prisma requires unique field)
        where: { id: numericCustomerId },
        data: {
          ...restData,
          notes: notes === null ? '' : notes, // Explicitly convert null to empty string
          // No longer on the form: what the RMS import holds is left as it is.
          delivery_person: delivery_person === undefined ? undefined : toNumberOrNull(delivery_person),
          reqbottles: toNumberOrNull(reqbottles),
          depositamount: toNumberOrNull(depositamount),
          // A percentage such as 10.50: kept to 2 decimals.
          tax: toNumberOrNull(tax) === null ? null : Math.round((toNumberOrNull(tax) as number) * 100) / 100,
          rate_per_bottle: toNumberOrNull(rate_per_bottle),
          // Ensure date fields are correctly formatted if they exist
          dateofbirth: data.dateofbirth ? new Date(data.dateofbirth) : null,
          datefirstcontacted: data.datefirstcontacted ? new Date(data.datefirstcontacted) : null,
          deliverydate: data.deliverydate ? new Date(data.deliverydate) : null,
          modifydate: new Date(),
        },
      });

      // Delivery days are only changed when the form sends them.
      if (deliverydays !== undefined && customer.customerid !== null) {
        await saveDeliveryDays(tx, customer.customerid, parseDeliveryDays(deliverydays))
      }

      if (truckid !== undefined && customer.customerid !== null) {
        await saveCustomerTruck(tx, customer.customerid, parseTruckId(truckid))
      }

      return customer
    });

    return res.status(200).json(updatedCustomer);
  } catch (error) {
    console.error('Failed to update customer:', error);
    return res.status(500).json({ error: 'Unable to update customer' });
  } finally {
    await prisma.$disconnect();
  }
}
