import { NextApiRequest, NextApiResponse } from 'next/types';
import prisma from 'src/lib/prisma';

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const { startDate, endDate, voucherTypeId } = req.query;

    if (!startDate || !endDate || voucherTypeId === undefined || voucherTypeId === '') {
      return res.status(400).json({ error: 'startDate, endDate, and voucherTypeId are required' });
    }

    const start = String(startDate);
    const end = String(endDate);
    const typeId = Number(voucherTypeId);

    if (!CALENDAR_DAY.test(start) || !CALENDAR_DAY.test(end) || start > end) {
      return res.status(400).json({ error: 'startDate and endDate must be YYYY-MM-DD, with startDate on or before endDate' });
    }

    if (!Number.isInteger(typeId)) {
      return res.status(400).json({ error: 'voucherTypeId must be a number' });
    }

    // Whole calendar days, like Account Reports. The old BETWEEN two midnight
    // timestamps only matched an instant, so any time of day on the last date
    // fell outside the period.
    const result = await prisma.$queryRaw`
      SELECT
        v.voucherno,
        v.voucherdate,
        json_agg(
          json_build_object(
            'debitamount', vt.debitamount,
            'creditamount', vt.creditamount,
            'accountcode', vt.accountcode,
            'accountname', COALESCE(ah.accountname, NULLIF(TRIM(CONCAT_WS(' ', c.firstname, c.lastname)), ''))
          )
          ORDER BY vt.id
        ) AS transactions
      FROM vouchers v
      LEFT JOIN voucher_trans vt ON v.voucherno = vt.voucherno
      -- The account's name, from its latest live record (as the account lists do).
      LEFT JOIN LATERAL (
        SELECT accountname
        FROM accounts_head
        WHERE accountcode = vt.accountcode
          AND COALESCE(isdeleted, false) = false
        ORDER BY id DESC
        LIMIT 1
      ) ah ON true
      -- Customer accounts (RC-1894) are named after the customer.
      LEFT JOIN LATERAL (
        SELECT firstname, lastname
        FROM customer
        WHERE ah.accountname IS NULL
          AND accountno = vt.accountcode
          AND COALESCE(isdeleted, false) = false
        ORDER BY id DESC
        LIMIT 1
      ) c ON true
      WHERE v.vouchertype = ${typeId}
        AND COALESCE(v.isdeleted, false) = false
        AND v.voucherdate >= ${start}::date
        AND v.voucherdate < (${end}::date + INTERVAL '1 day')
      GROUP BY v.voucherno, v.voucherdate
      ORDER BY v.voucherdate ASC, v.voucherno ASC
    `;

    return res.status(200).json({ result });
  } catch (error) {
    console.error('Error fetching data:', error);

    return res.status(500).json({ error: 'Failed to fetch general journal report' });
  }
}
