import { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Grid from '@mui/material/Grid'
import MenuItem from '@mui/material/MenuItem'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'

import CustomTextField from 'src/@core/components/mui/text-field'
import Icon from 'src/@core/components/icon'
import { authFetch } from 'src/lib/api-client'
import { businessToday } from 'src/lib/calendar-date'
import { formatDisplayDate } from 'src/lib/display-date'
import { describeMonths, monthsBetween, RateChange } from 'src/lib/rate-history'
import PrintableList, { PrintColumn } from 'src/views/reports/PrintableList'

// When each customer's rate last went up, so the office knows whether the next
// increase letter comes after 12, 18 or 24 months.

type RateRow = {
  customerid: number
  name: string
  accountno: string | null
  rate: number | null
  firstOrder: string | null
  lastOrder: string | null
  lastIncrease: RateChange | null
  previousIncrease: RateChange | null
  reduced: RateChange | null
  lastPrice: number | null
}

const AGES = [
  { value: 0, label: 'All customers' },
  { value: 12, label: '1 year or more ago' },
  { value: 18, label: '18 months or more ago' },
  { value: 24, label: '2 years or more ago' }
]

type SortBy = 'oldest' | 'newest' | 'name'

const PRINT_COLUMNS: PrintColumn[] = [
  { title: 'Customer Name', width: '27%' },
  { title: 'Account No.', width: '11%' },
  { title: 'Rate Now', width: '9%', align: 'right' },
  { title: 'Last Increase', width: '12%' },
  { title: 'Old - New', width: '10%' },
  { title: 'Time Since', width: '16%' },
  { title: 'Before That', width: '11%' }
]

// The day the present rate has been counted from: the last increase, or the first
// order for a customer whose rate never went up.
const rateSince = (row: RateRow) => row.lastIncrease?.date ?? row.firstOrder

const isActive = (row: RateRow, today: string) => row.lastOrder !== null && monthsBetween(row.lastOrder, today) < 3

const noteFor = (row: RateRow) => {
  const notes: string[] = []
  if (row.reduced) notes.push(`Reduced to ${row.reduced.to} on ${formatDisplayDate(row.reduced.date)}`)
  if (row.rate !== null && row.lastPrice !== null && row.rate !== row.lastPrice) {
    notes.push(`Last order was at ${row.lastPrice}`)
  }

  return notes.join('. ')
}

const RateIncreasesPage = () => {
  const [data, setData] = useState<RateRow[] | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [minMonths, setMinMonths] = useState(0)
  const [sortBy, setSortBy] = useState<SortBy>('oldest')
  // Closed customers would otherwise head the list, as their rate stopped moving.
  const [activeOnly, setActiveOnly] = useState(true)
  const today = businessToday()

  useEffect(() => {
    let active = true
    setError('')
    setData(null)

    const load = async () => {
      try {
        const response = await authFetch('/api/rate-increases')
        // A timeout answers with plain text, not JSON.
        const body = await response.json().catch(() => ({}))
        if (!response.ok || !body.result) throw new Error(body.error || 'Could not load the rate increases. Please press Retry.')
        if (active) setData(body.result)
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load the rate increases')
      }
    }

    load()

    return () => {
      active = false
    }
  }, [reloadKey])

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase()
    const byName = (a: RateRow, b: RateRow) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true })

    return (data ?? [])
      .filter(row => !term || [row.name, row.accountno].some(value => String(value ?? '').toLowerCase().includes(term)))
      .filter(row => !activeOnly || isActive(row, today))
      .filter(row => {
        const since = rateSince(row)

        return !minMonths || (since !== null && monthsBetween(since, today) >= minMonths)
      })
      .sort((a, b) => {
        if (sortBy === 'name') return byName(a, b)
        const [sinceA, sinceB] = [rateSince(a), rateSince(b)]
        // Customers without any order have no date and go last either way.
        if (!sinceA || !sinceB) return Number(!sinceA) - Number(!sinceB) || byName(a, b)

        return (sortBy === 'oldest' ? sinceA.localeCompare(sinceB) : sinceB.localeCompare(sinceA)) || byName(a, b)
      })
  }, [data, search, minMonths, sortBy, activeOnly, today])

  const timeSince = (row: RateRow) => {
    const since = rateSince(row)

    return since ? describeMonths(monthsBetween(since, today)) : '-'
  }
  const age = AGES.find(option => option.value === minMonths)
  const summary = `${rows.length} customer${rows.length === 1 ? '' : 's'}${
    activeOnly ? ' with an order in the last 3 months' : ''
  }${minMonths ? ` · rate last increased ${age?.label}` : ''}${
    search.trim() ? ` · matching "${search.trim()}"` : ''
  }`

  return (
    <>
      <PrintableList
        title='Rate Increase Report'
        subtitle={`${summary} · printed ${formatDisplayDate(today)}`}
        columns={PRINT_COLUMNS}
        rows={rows.map(row => [
          row.name,
          row.accountno ?? '',
          row.rate ?? '-',
          row.lastIncrease ? formatDisplayDate(row.lastIncrease.date) : 'Never',
          row.lastIncrease ? `${row.lastIncrease.from} - ${row.lastIncrease.to}` : '-',
          timeSince(row),
          row.previousIncrease ? formatDisplayDate(row.previousIncrease.date) : '-'
        ])}
      />
      <Card>
        <CardHeader
          title='Rate Increase Report'
          subheader="When each customer's rate last went up, taken from the price on their orders. If it never went up, the time is counted from their first order."
        />
        <CardContent>
          <Grid container spacing={4} alignItems='flex-end'>
            <Grid item xs={12} md={4}>
              <CustomTextField
                fullWidth
                label='Search customer'
                placeholder='Name or account #'
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <CustomTextField
                select
                fullWidth
                label='Rate last increased'
                value={minMonths}
                onChange={event => setMinMonths(Number(event.target.value))}
              >
                {AGES.map(option => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </CustomTextField>
            </Grid>
            <Grid item xs={6} md={3}>
              <CustomTextField
                select
                fullWidth
                label='Sort by'
                value={sortBy}
                onChange={event => setSortBy(event.target.value as SortBy)}
              >
                <MenuItem value='oldest'>Oldest increase first</MenuItem>
                <MenuItem value='newest'>Newest increase first</MenuItem>
                <MenuItem value='name'>Customer name</MenuItem>
              </CustomTextField>
            </Grid>
            <Grid item xs={12} md={2}>
              <Button
                variant='contained'
                startIcon={<Icon icon='tabler:printer' />}
                onClick={() => window.print()}
                disabled={!rows.length}
              >
                Print
              </Button>
            </Grid>
            <Grid item xs={12} sx={{ pt: theme => `${theme.spacing(2)} !important` }}>
              <FormControlLabel
                control={<Checkbox checked={activeOnly} onChange={event => setActiveOnly(event.target.checked)} />}
                label='Only customers with an order in the last 3 months'
              />
            </Grid>
          </Grid>
        </CardContent>

        {error ? (
          <Alert
            severity='error'
            sx={{ mx: 5, mb: 4 }}
            action={
              <Button color='inherit' size='small' onClick={() => setReloadKey(key => key + 1)}>
                Retry
              </Button>
            }
          >
            {error}
          </Alert>
        ) : null}
        {!data && !error ? (
          <Typography variant='body2' sx={{ px: 5, pb: 4, color: 'text.secondary' }}>
            Loading rate increases…
          </Typography>
        ) : null}

        {data ? (
          <>
            <Typography variant='body2' sx={{ px: 5, pb: 3, color: 'text.secondary' }}>
              {summary}
            </Typography>
            <TableContainer sx={{ maxHeight: '70vh' }}>
              <Table stickyHeader size='small' aria-label='Rate increases'>
                <TableHead>
                  <TableRow>
                    <TableCell>Customer Name</TableCell>
                    <TableCell>Account #</TableCell>
                    <TableCell align='right'>Rate Now</TableCell>
                    <TableCell>Last Increase</TableCell>
                    <TableCell>Old → New</TableCell>
                    <TableCell>Time Since</TableCell>
                    <TableCell>Increase Before That</TableCell>
                    <TableCell>First Order</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(row => {
                    const note = noteFor(row)

                    return (
                      <TableRow key={row.customerid} hover>
                        <TableCell sx={{ fontWeight: 600 }}>
                          {row.name || `Customer ${row.customerid}`}
                          {note ? (
                            <Typography variant='caption' sx={{ display: 'block', color: 'warning.dark' }}>
                              {note}
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.accountno}</TableCell>
                        <TableCell align='right'>{row.rate ?? '-'}</TableCell>
                        <TableCell>{row.lastIncrease ? formatDisplayDate(row.lastIncrease.date) : 'Never'}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {row.lastIncrease ? `${row.lastIncrease.from} → ${row.lastIncrease.to}` : '-'}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{timeSince(row)}</TableCell>
                        <TableCell>{row.previousIncrease ? formatDisplayDate(row.previousIncrease.date) : '-'}</TableCell>
                        <TableCell>{formatDisplayDate(row.firstOrder, '-')}</TableCell>
                      </TableRow>
                    )
                  })}
                  {!rows.length ? (
                    <TableRow>
                      <TableCell colSpan={8} sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>
                        No customer matches.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        ) : null}
      </Card>
    </>
  )
}

export default RateIncreasesPage
