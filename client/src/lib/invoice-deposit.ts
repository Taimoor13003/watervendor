// A bottle deposit typed in by hand when invoicing a new customer: number of
// bottles and the deposit per bottle. It is printed on that invoice under the
// water bill, with a note that it is fully refundable, and is not saved
// anywhere. An invoice without one prints exactly as before.
export type InvoiceDeposit = { bottles: number; rate: number }

export const depositTotal = (deposit: InvoiceDeposit) => Math.round(deposit.bottles * deposit.rate * 100) / 100

// From the two boxes on the invoice screen: whole bottles and a rate in rupees,
// both above zero, or no deposit at all.
export const parseDeposit = (bottles: string, rate: string): InvoiceDeposit | null => {
  const count = bottles.trim()
  const perBottle = rate.trim().replace(/,/g, '')
  if (!/^\d+$/.test(count) || !/^\d+(\.\d{1,2})?$/.test(perBottle)) return null
  const deposit = { bottles: Number(count), rate: Number(perBottle) }

  return deposit.bottles > 0 && deposit.rate > 0 ? deposit : null
}

// Carried to the print page in the URL as customer:bottles:rate, comma
// separated, e.g. "905:2:1500,1723:1:1000".
export const depositsToParam = (deposits: Record<string, InvoiceDeposit | null | undefined>) =>
  Object.entries(deposits)
    .filter((entry): entry is [string, InvoiceDeposit] => Boolean(entry[1]))
    .map(([customerId, { bottles, rate }]) => `${customerId}:${bottles}:${rate}`)
    .join(',')

export const depositsFromParam = (param: string | null | undefined): Record<string, InvoiceDeposit> => {
  const deposits: Record<string, InvoiceDeposit> = {}
  for (const part of (param || '').split(',')) {
    const [customerId, bottles, rate, ...rest] = part.split(':')
    if (!customerId || rest.length || !/^\d+$/.test(customerId)) continue
    const deposit = parseDeposit(bottles || '', rate || '')
    if (deposit) deposits[customerId] = deposit
  }

  return deposits
}
