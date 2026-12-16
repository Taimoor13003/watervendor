// When each customer's rate per bottle last went up, worked out from the price on
// their orders: the RMS never stored a rate history, but every order since 2004
// carries the price charged that day.

/** Orders in a row at the same price. Days are YYYY-MM-DD, oldest first. */
export type PriceRun = { price: number; from: string; to: string; orders: number }

export type RateChange = { date: string; from: number; to: number }

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000

// A few orders at another price that then go straight back are typing slips (one
// order at 150 in the middle of 220s), not a rate change and back.
const isSlip = (runs: PriceRun[], index: number) => {
  const run = runs[index]

  return (
    index > 0 &&
    index < runs.length - 1 &&
    runs[index - 1].price === runs[index + 1].price &&
    run.orders <= 3 &&
    daysBetween(run.from, run.to) <= 31
  )
}

export const withoutSlips = (runs: PriceRun[]) => {
  const cleaned = runs.map(run => ({ ...run }))

  for (;;) {
    // Shortest first: in 220, 170 (1 order), 220 (3), 170 ... the single order goes
    // before it can make the 3 orders beside it look like the slip.
    const slips = cleaned.map((run, index) => ({ run, index })).filter(({ index }) => isSlip(cleaned, index))
    if (!slips.length) return cleaned
    const { index } = slips.reduce((least, slip) => (slip.run.orders < least.run.orders ? slip : least))
    const [before, , after] = cleaned.slice(index - 1, index + 2)
    cleaned.splice(index - 1, 3, {
      price: before.price,
      from: before.from,
      to: after.to,
      orders: before.orders + after.orders
    })
  }
}

/** The last increase, the one before it, and a reduction made since, if any. */
export const summarizeRates = (runs: PriceRun[]) => {
  const cleaned = withoutSlips(runs)
  const changes: RateChange[] = cleaned
    .slice(1)
    .map((run, index) => ({ date: run.from, from: cleaned[index].price, to: run.price }))
  const increases = changes.filter(change => change.to > change.from)
  const lastChange = changes[changes.length - 1]

  return {
    lastIncrease: increases[increases.length - 1] ?? null,
    previousIncrease: increases[increases.length - 2] ?? null,
    reduced: lastChange && lastChange.to < lastChange.from ? lastChange : null,
    lastPrice: cleaned[cleaned.length - 1]?.price ?? null
  }
}

/** Whole months from one calendar day to another. */
export const monthsBetween = (from: string, to: string) => {
  const [y1, m1, d1] = from.split('-').map(Number)
  const [y2, m2, d2] = to.split('-').map(Number)

  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0)
}

/** 20 -> "1 year 8 months" */
export const describeMonths = (months: number) => {
  if (months < 1) return 'Under 1 month'
  const years = Math.floor(months / 12)
  const rest = months % 12

  return [years ? `${years} year${years === 1 ? '' : 's'}` : '', rest ? `${rest} month${rest === 1 ? '' : 's'}` : '']
    .filter(Boolean)
    .join(' ')
}
