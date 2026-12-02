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
        // A date typed as on the bill ("14/11/2026", "14-11", "14.11.2026") also
        // finds orders by invoice date, the date printed on the customer's
        // invoice. Only for date-like searches: formatting every order's dates
        // made each name search about half a second slower on live.
        const isDateSearch = /\d/.test(search) && /^[\d/.\- ]+$/.test(search);
        const dateParam = values.length + 3;
        const dateClause = isDateSearch
          ? `TO_CHAR(o.orderdate, 'DD-MM-YYYY') ILIKE $${dateParam} OR
              TO_CHAR(o.invoicedate, 'DD-MM-YYYY') ILIKE $${dateParam} OR`
          : '';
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
              ${dateClause}
              CONCAT(c.firstname, ' ', c.lastname) ILIKE $${like} OR
              c.firstname ILIKE $${like} OR
              c.lastname ILIKE $${like} OR
              c.accountno ILIKE $${like}
            )
          END
        )`);
        values.push(`%${search}%`, search);
        if (isDateSearch) values.push(`%${search.replace(/[/.]/g, '-').replace(/\s+/g, '')}%`);
      }

      const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
      const fromClause = `
        FROM orders o
        LEFT JOIN customer c ON c.customerid = o.customerid
        ${whereClause}`;

      const columns = `
          o.id,
          o.orderid,
          o.orderno,
          o.orderdate,
          o.invoicedate,
          o.orderstatus,
          COALESCE(o.ispaymentreceived, false) AS ispaymentreceived,
          c.firstname,
          c.lastname,
          c.customerid`;
      const limits = `LIMIT ${limitNumber} OFFSET ${offset}`;

      let orders: any[];
      let totalCount: number;
      if (search) {
        // A search matches few orders: find them all first, then sort and count
        // only those. Left to itself the planner walks every order in date order
        // looking for a page of matches (3.5 s locally for one order number).
        const result = await prisma.$queryRawUnsafe<any[]>(
          `WITH matched AS MATERIALIZED (SELECT ${columns} ${fromClause})
           SELECT matched.*, COUNT(*) OVER()::int AS total_count
           FROM matched
           ORDER BY orderdate DESC NULLS LAST, orderid DESC, id DESC
           ${limits}`,
          ...values
        );
        orders = result.map(({ total_count, ...order }) => order);
        totalCount = result.length > 0 ? Number(result[0].total_count) : 0;
      } else {
        // The whole list or a date range: the page walks orders_orderdate_list_idx
        // and stops after LIMIT rows, and the total is a separate count. Counting
        // inside the page query (COUNT(*) OVER()) read and sorted all 350k orders
        // on every page, 2.5 s on live.
        orders = await prisma.$queryRawUnsafe<any[]>(
          `SELECT ${columns} ${fromClause}
           ORDER BY o.orderdate DESC NULLS LAST, o.orderid DESC, o.id DESC
           ${limits}`,
          ...values
        );
        const [{ total }] = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
          `SELECT COUNT(*)::int AS total ${fromClause}`,
          ...values
        );
        totalCount = Number(total);
      }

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
