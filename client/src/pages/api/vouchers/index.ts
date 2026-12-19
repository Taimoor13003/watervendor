import type { NextApiRequest, NextApiResponse } from 'next/types';
import { Prisma, PrismaClient } from '@prisma/client';
import { vouchertypes } from 'src/constant';
import { parseCalendarDate } from 'src/lib/calendar-date';
import { requireApiAuth } from 'src/lib/require-invoice-auth';

const prisma = new PrismaClient();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') {
    try {
      const { page = 1, limit = 10, type = '', from = '', to = '' } = req.query;
      const pageNumber = Math.max(1, parseInt(page as string) || 1);
      const limitNumber = Math.min(100, Math.max(1, parseInt(limit as string) || 10));
      const offset = (pageNumber - 1) * limitNumber;
      const searchText = String(req.query.searchText ?? '').trim();

      const fromDate = from ? parseCalendarDate(from) : null;
      const toDate = to ? parseCalendarDate(to) : null;
      const typeId = type === '' ? null : Number(type);
      if (
        (from && !fromDate) ||
        (to && !toDate) ||
        (typeId !== null && !vouchertypes.some(voucherType => voucherType.id === typeId))
      ) {
        return res.status(400).json({ message: 'Invalid voucher type or date' });
      }

      // Deleted vouchers (Delete button, or a payment taken back) stay in the
      // table for history but are not listed.
      const conditions: Prisma.Sql[] = [Prisma.sql`COALESCE(v.isdeleted, false) = false`];
      if (typeId !== null) conditions.push(Prisma.sql`v.vouchertype = ${typeId}`);
      if (fromDate) conditions.push(Prisma.sql`v.voucherdate >= ${String(from)}::date`);
      if (toDate) conditions.push(Prisma.sql`v.voucherdate < ${String(to)}::date + 1`);
      if (searchText) {
        // Dates are searched the way the list shows them; "1/7/2026" finds 01/07/2026.
        const asDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(searchText);
        const pattern = asDate
          ? `%${asDate[1].padStart(2, '0')}/${asDate[2].padStart(2, '0')}/${asDate[3]}%`
          : `%${searchText}%`;
        const matchingTypes = vouchertypes
          .filter(voucherType => voucherType.name.toLowerCase().includes(searchText.toLowerCase()))
          .map(voucherType => voucherType.id);

        conditions.push(Prisma.sql`(
          CAST(v.voucherno AS varchar) ILIKE ${pattern}
          OR CAST(v.voucheramount AS varchar) ILIKE ${pattern}
          OR to_char(v.voucherdate, 'DD/MM/YYYY') ILIKE ${pattern}
          OR COALESCE(v.description, '') ILIKE ${pattern}
          ${matchingTypes.length ? Prisma.sql`OR v.vouchertype IN (${Prisma.join(matchingTypes)})` : Prisma.empty}
        )`);
      }
      const where = conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;

      const [vouchers, counted] = await Promise.all([
        prisma.$queryRaw<any[]>`
          SELECT v.*
          FROM vouchers v
          ${where}
          ORDER BY v.voucherdate DESC NULLS LAST, v.id DESC
          LIMIT ${limitNumber}
          OFFSET ${offset}
        `,
        prisma.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count FROM vouchers v ${where}`,
      ]);

      const typeMap = new Map(vouchertypes.map(t => [t.id, t.name]));
      const decorated = vouchers.map(v => ({
        ...v,
        vouchertype: typeMap.get(v.vouchertype as number) ?? v.vouchertype,
      }));

      return res.status(200).json({ data: decorated, count: counted[0].count });
    } catch (error) {
      console.error('Failed to fetch vouchers:', error);
      return res.status(400).json({ message: 'Something went wrong!' });
    }
  } else if (req.method === 'POST') {
    try {
      const { description, vouchertype, voucherdate, transactions = [] } = req.body;

      if (!description || !voucherdate || !Array.isArray(transactions) || transactions.length === 0) {
        return res.status(400).json({ message: 'Missing description, voucherdate, or transactions' });
      }

      // Voucher dates are calendar days; see src/lib/calendar-date.ts.
      const parsedDate = parseCalendarDate(voucherdate);
      if (!parsedDate) {
        return res.status(400).json({ message: 'Invalid voucherdate' });
      }

      const totals = transactions.reduce(
        (acc: { debit: number; credit: number }, t: any) => ({
          debit: acc.debit + (Number(t.debit) || 0),
          credit: acc.credit + (Number(t.credit) || 0),
        }),
        { debit: 0, credit: 0 }
      );

      if (totals.debit <= 0 || totals.credit <= 0 || Math.abs(totals.debit - totals.credit) > 0.001) {
        return res.status(400).json({ message: 'Voucher debit and credit totals must be positive and balanced' });
      }

      const typeMap = new Map(
        vouchertypes.map(t => [t.name.toLowerCase(), t.id])
      );
      const typeId = typeof vouchertype === 'number'
        ? vouchertype
        : typeMap.get(String(vouchertype).toLowerCase()) ?? null;

      const voucherRecord = await prisma.$transaction(async tx => {
        const max = await tx.vouchers.aggregate({ _max: { voucherno: true } })
        const nextNumber = (max._max.voucherno ?? 0) + 1
        const created = await tx.vouchers.create({
          data: {
            voucherno: nextNumber,
            voucherdate: parsedDate,
            description,
            voucheramount: Math.max(totals.debit, totals.credit),
            vouchertype: typeId,
            modifydate: new Date(),
          },
        })

        await tx.voucher_trans.createMany({
          data: transactions.map((t: any) => ({
            voucherno: created.voucherno ?? created.id,
            accountcode: t.accountCode || '',
            chqno: t.chqno || '',
            debitamount: Number(t.debit) || 0,
            creditamount: Number(t.credit) || 0,
          })),
        })

        return created
      })

      return res.status(201).json({ message: 'Voucher created', voucherno: voucherRecord.voucherno });
    } catch (error) {
      console.error('Error creating voucher:', error);
      return res.status(500).json({ message: 'Failed to create voucher' });
    } finally {
      await prisma.$disconnect();
    }
  } else if (req.method === 'DELETE') {
    if (!(await requireApiAuth(req, res))) return;

    // Soft delete, like receipt vouchers: Account Reports and Monthly Profit
    // already skip vouchers marked isdeleted.
    const id = Number(req.query.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'A valid voucher id is required' });
    }
    try {
      const updated = await prisma.vouchers.updateMany({
        where: { id, OR: [{ isdeleted: false }, { isdeleted: null }] },
        data: { isdeleted: true, modifydate: new Date() },
      });
      if (updated.count === 0) {
        return res.status(404).json({ message: 'Voucher not found or already deleted' });
      }

      return res.status(200).json({ message: 'Voucher deleted' });
    } catch (error) {
      console.error('Error deleting voucher:', error);

      return res.status(500).json({ message: 'Failed to delete voucher' });
    }
  } else {
    res.setHeader('Allow', ['GET', 'POST', 'DELETE']);
    res.status(405).end(`Method ${req.method} Not Allowed`);
  }
}
