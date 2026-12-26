import { requirementOptions } from 'src/lib/requirements'
import type { NextApiRequest, NextApiResponse } from 'next/types';
import prisma from 'src/lib/prisma';
import { listTrucks } from 'src/lib/delivery-trucks';
import { deliveryDaysFromRows } from 'src/lib/delivery-days';

type CustomerRow = {
  id: number;
  customerid: number | null;
  firstname: string | null;
  lastname: string | null;
  datefirstcontacted: Date | string | null;
  customertype: string | null;
  dateofbirth: Date | string | null;
  accountno: string | null;
  telephoneres: string | null;
  telephoneoffice: string | null;
  addressres: string | null;
  email: string | null;
  deliverydate: Date | string | null;
  deliveryarea: string | null;
  paymentmode: string | null;
  notes: string | null;
  addressoffice: string | null;
  depositamount: number | null;
  requirement: string | null;
  reqbottles: number | null;
  tax: number | null;
  rate_per_bottle: number | null;
  istaxable: boolean | null;
  isdepositvoucherdone: boolean | null;
  gender: string | null;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const { id } = req.query;
  if (!id) {
    return res.status(400).json({ message: 'Missing customer id' });
  }

  try {
    const [
      customerData,
      customerTypes,
      pickrequirement,
      paymentmode,
      deliveryTrucks,
      deliveryAreas,
      scheduleRows,
      customerTruck
    ] = await Promise.all([
      prisma.$queryRaw<CustomerRow[]>`
        SELECT
          c.id,
          c.customerid,
          c.firstname,
          c.lastname,
          c.datefirstcontacted,
          c.customertype,
          c.dateofbirth,
          c.accountno,
          c.telephoneres,
          c.telephoneoffice,
          c.addressres,
          c.email,
          c.deliverydate,
          c.deliveryarea,
          c.paymentmode,
          c.notes,
          c.addressoffice,
          c.depositamount,
          c.requirement,
          c.reqbottles,
          c.tax,
          c.rate_per_bottle,
          c.istaxable,
          c.isdepositvoucherdone,
          c.gender
        FROM customer c
        WHERE c.customerid = ${Number(id)} AND (c.isdeleted IS DISTINCT FROM TRUE)
        LIMIT 1
      `,
      prisma.pick_customertype.findMany({ select: { id: true, customertype: true } }),
      prisma.pick_requirement.findMany({ select: { id: true, requirement: true } }),
      // Coupons are no longer sold (client, 11 Nov 2026), so Coupon is not offered.
      prisma.pick_paymentmode.findMany({ where: { NOT: { paymentmode: 'Coupon' } }, select: { id: true, paymentmode: true } }),
      listTrucks(),
      prisma.pick_deliveryarea.findMany({ select: { id: true, deliveryarea: true } }),
      // customer_schedule is keyed by the customer number, like the rest of the RMS tables.
      prisma.customer_schedule.findMany({ where: { customerid: Number(id) } }),
      prisma.customer_trucks.findUnique({ where: { customerid: Number(id) } })
    ]);

    if (!customerData || customerData.length === 0) {
      return res.status(404).json({ message: 'Customer not found' });
    }

    const customer = customerData[0];

    const serializedPaymentMode = paymentmode.map(pm => ({
      ...pm,
      requirement: 'Default Requirement' // schema lacks requirement; keep client happy
    }));

    const formatDate = (date: Date | string | null) => {
      if (!date) return '';
      try {
        return new Date(date as any).toISOString().split('T')[0];
      } catch (e) {
        return '';
      }
    };

    const serializedCustomer = {
      ...customer,
      id: customer.id.toString(),
      customerid: customer.customerid?.toString() || '',
      reqbottles: customer.reqbottles?.toString() || '',
      depositamount: customer.depositamount?.toString() || '',
      tax: customer.tax?.toString() || '',
      rate_per_bottle: customer.rate_per_bottle?.toString() || '',
      truckid: customerTruck?.truckid.toString() || '',
      dateofbirth: formatDate(customer.dateofbirth),
      datefirstcontacted: formatDate(customer.datefirstcontacted),
      deliverydate: formatDate(customer.deliverydate),
      istaxable: customer.istaxable ?? false,
      isdepositvoucherdone: customer.isdepositvoucherdone ?? false,
      gender: customer.gender || 'Mr',
      deliverydays: deliveryDaysFromRows(scheduleRows),
    };

    return res.status(200).json({
      customerData: serializedCustomer,
      customerTypes,
      pickrequirement: requirementOptions(pickrequirement, customer.requirement),
      paymentmode: serializedPaymentMode,
      deliveryTrucks,
      deliveryAreas,
    });
  } catch (error: any) {
    console.error('Error loading customer edit data:', error);
    return res.status(500).json({ message: 'Failed to load customer' });
  } finally {
    await prisma.$disconnect();
  }
}
