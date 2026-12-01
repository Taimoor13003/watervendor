import type { NextApiRequest, NextApiResponse } from 'next/types';
import prisma from 'src/lib/prisma';
import { requireApiAuth } from 'src/lib/require-invoice-auth'
import { toCalendarDateString } from 'src/lib/calendar-date';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {

  if (!(await requireApiAuth(req, res))) return

  if (req.method === 'GET') {
    try {
      const {
        page = '1',
        limit = '10',
        searchText = '',
        fromDate = '',
        toDate = ''
      } = req.query;

      const pageNumber = parseInt(page as string, 10);
      const limitNumber = parseInt(limit as string, 10);
      const offset = (pageNumber - 1) * limitNumber;

      const search = (searchText as string)?.trim();

      const whereConditions: string[] = ['o.isdeleted IS DISTINCT FROM TRUE'];
      const values: any[] = [];

      if (fromDate && toDate) {
        // Plain calendar days, end day included. BETWEEN on browser timestamps
        // dropped every order dated on the last day of the range.
        const from = toCalendarDateString(fromDate);
        const to = toCalendarDateString(toDate);
        if (!from || !to || from > to) {
          return res.status(400).json({ message: 'fromDate and toDate must be YYYY-MM-DD, from on or before to' });
        }
        whereConditions.push(
          `o.orderdate >= $${values.length + 1}::date AND o.orderdate < ($${values.length + 2}::date + INTERVAL '1 day')`
        );
        values.push(from, to);
      }

      if (search) {
        // A search that is exactly one customer's name (ignoring case, dots and
        // spacing) or account number shows only that customer: "Systems Ltd"
        // must not also list "Systems Ltd. Azad Trade Center", whose orders
        // would then be marked paid by mistake. Anything else matches anywhere.
        const like = values.length + 1;
        const exact = values.length + 2;
        const norm = (expr: string) => `btrim(regexp_replace(lower(COALESCE(${expr}, '')), '[^a-z0-9]+', ' ', 'g'))`;
        const exactCustomers = `
          SELECT x.customerid FROM customer x
          WHERE x.isdeleted IS DISTINCT FROM TRUE
            AND (${norm(`CONCAT(x.firstname, ' ', x.lastname)`)} = ${norm(`$${exact}`)}
                 OR lower(x.accountno) = lower($${exact}))`;
        whereConditions.push(`(
          CASE WHEN EXISTS (${exactCustomers})
            THEN o.customerid IN (${exactCustomers})
            ELSE (
              o.orderno ILIKE $${like} OR
              TO_CHAR(o.orderdate, 'DD-MM-YYYY') ILIKE $${like} OR
              CONCAT(c.firstname, ' ', c.lastname) ILIKE $${like} OR
              c.firstname ILIKE $${like} OR
              c.lastname ILIKE $${like} OR
              c.accountno ILIKE $${like}
            )
          END
        )`);
        values.push(`%${search}%`, search);
      }

      const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

      const query = `
        SELECT 
          o.id,
          o.orderid, 
          o.orderno, 
          o.orderdate, 
          o.orderstatus,
          COALESCE(o.ispaymentreceived, false) AS ispaymentreceived,
          c.firstname, 
          c.lastname, 
          c.customerid,
          COUNT(*) OVER() as total_count
        FROM orders o
        LEFT JOIN customer c ON c.customerid = o.customerid
        ${whereClause}
        ORDER BY o.orderdate DESC NULLS LAST, o.orderid DESC, o.id DESC
        LIMIT ${limitNumber}
        OFFSET ${offset}
      `;

      const result = await prisma.$queryRawUnsafe<any[]>(query, ...values);

      const orders = result.map(({ total_count, ...order }) => order);
      const totalCount = result.length > 0 ? parseInt(result[0].total_count, 10) : 0;

      res.status(200).json({ data: orders, count: totalCount });
    } catch (error: any) {
      console.error('🔥 Error in /api/orders:', error);
      res.status(500).json({ message: 'Failed to fetch orders' });
    }
  } else if (req.method === 'DELETE') {
    try {
      const { id } = req.query;
      if (!id) {
        return res.status(400).json({ message: 'Missing order id' });
      }

      await prisma.orders.update({
        where: { id: Number(id) },
        data: { isdeleted: true }
      });

      return res.status(200).json({ message: 'Order deleted' });
    } catch (error: any) {
      console.error('🔥 Error deleting order:', error);
      return res.status(500).json({ message: 'Failed to delete order' });
    }
  } else {
    res.setHeader('Allow', ['GET', 'DELETE']);
    res.status(405).end(`Method ${req.method} Not Allowed`);
  }
}
