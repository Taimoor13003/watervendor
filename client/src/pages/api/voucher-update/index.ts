import type { NextApiRequest, NextApiResponse } from 'next/types'
import prisma from 'src/lib/prisma'
import { vouchertypes } from 'src/constant'
import { parseCalendarDate } from 'src/lib/calendar-date'

const toNumberOrNull = (value: any) => {
  if (value === '' || value === null || value === undefined) return null
  const num = Number(value)
  return Number.isNaN(num) ? null : num
}

const sumLines = (lines: { debitamount: number | null; creditamount: number | null }[]) =>
  lines.reduce(
    (acc, l) => ({ debit: acc.debit + (l.debitamount ?? 0), credit: acc.credit + (l.creditamount ?? 0) }),
    { debit: 0, credit: 0 }
  )

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PUT') {
    res.setHeader('Allow', ['PUT'])
    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  try {
    const {
      voucherid,
      voucherno,
      description,
      vouchertype,
      voucherdate,
      voucheramount,
      transactions,
    } = req.body

    if (!voucherid || !voucherno) {
      return res.status(400).json({ message: 'Voucher id and number are required' })
    }

    // Voucher dates are calendar days; see src/lib/calendar-date.ts.
    const parsedDate = parseCalendarDate(voucherdate)
    if (!parsedDate) {
      return res.status(400).json({ message: 'Invalid voucher date' })
    }

    const typeMap = new Map(vouchertypes.map(t => [t.name.toLowerCase(), t.id]))
    const typeId = typeof vouchertype === 'number'
      ? vouchertype
      : typeMap.get(String(vouchertype).toLowerCase()) ?? null

    // Each line is saved by its own id. A page opened before this change sends one
    // line with no id; writing it over the whole voucher would wreck the entry.
    if (!Array.isArray(transactions)) {
      return res.status(400).json({ message: 'Please refresh the page and try again' })
    }

    const voucher = await prisma.vouchers.findUnique({ where: { id: Number(voucherid) } })
    if (!voucher || voucher.voucherno !== Number(voucherno)) {
      return res.status(404).json({ message: 'Voucher not found' })
    }

    const stored = await prisma.voucher_trans.findMany({ where: { voucherno: Number(voucherno) } })
    const lines = transactions.map((t: any) => ({
      id: Number(t?.id),
      accountcode: String(t?.accountcode ?? '').trim(),
      chqno: String(t?.chqno ?? '').trim(),
      debitamount: toNumberOrNull(t?.debitamount) ?? 0,
      creditamount: toNumberOrNull(t?.creditamount) ?? 0,
    }))

    const storedIds = new Set(stored.map(l => l.id))
    const sentIds = new Set(lines.map(l => l.id))
    if (lines.length !== stored.length || sentIds.size !== stored.length || lines.some(l => !storedIds.has(l.id))) {
      return res.status(409).json({ message: 'This voucher has changed. Please refresh the page and try again' })
    }
    if (lines.some(l => !l.accountcode)) {
      return res.status(400).json({ message: 'Account code is required' })
    }

    const totals = sumLines(lines)
    const amount = toNumberOrNull(voucheramount) ?? Math.max(totals.debit, totals.credit)
    if ([amount, ...lines.flatMap(l => [l.debitamount, l.creditamount])].some(n => !Number.isInteger(n) || n < 0)) {
      return res.status(400).json({ message: 'Amounts must be whole rupees' })
    }

    // Some imported vouchers never balanced; those stay editable. One that does
    // balance must not be saved lopsided.
    const before = sumLines(stored)
    if (before.debit > 0 && before.debit === before.credit && totals.debit !== totals.credit) {
      return res.status(400).json({ message: 'Debit and credit totals must be equal' })
    }

    const saveVoucher = prisma.vouchers.update({
      where: { id: Number(voucherid) },
      data: {
        description: description ?? '',
        vouchertype: typeId,
        voucherdate: parsedDate,
        voucheramount: amount,
        modifydate: new Date(),
      },
    })

    const saveLines = lines.map(({ id, ...data }) => prisma.voucher_trans.update({ where: { id }, data }))

    await prisma.$transaction([saveVoucher, ...saveLines])

    return res.status(200).json({ message: 'Voucher updated' })
  } catch (error: any) {
    console.error('Failed to update voucher:', error)
    return res.status(500).json({ message: 'Failed to update voucher' })
  } finally {
    await prisma.$disconnect()
  }
}
