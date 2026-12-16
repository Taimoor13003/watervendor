// How often a customer takes water, as offered on New and Edit Customer. The
// client asked (15 Dec 2026) for Thrice Weekly, for customers served on alternate
// days, and for Monthly to go, since nobody orders once a month.
const REMOVED = ['monthly']
const THRICE_WEEKLY = 'Thrice Weekly'

type Requirement = { id: number; requirement: string | null }

const key = (value?: string | null) => (value ?? '').trim().toLowerCase()

/**
 * The Requirements choices built from the saved list. `current` is what the
 * customer being edited already has: it stays selectable even when it is no
 * longer offered, so opening and saving an old customer never blanks it.
 */
export const requirementOptions = (saved: Requirement[], current?: string | null) => {
  const options = saved.filter(item => key(item.requirement) && !REMOVED.includes(key(item.requirement)))

  for (const value of [THRICE_WEEKLY, current]) {
    if (key(value) && !options.some(item => key(item.requirement) === key(value))) {
      options.push({ id: -1 - options.length, requirement: value as string })
    }
  }

  return options
}
