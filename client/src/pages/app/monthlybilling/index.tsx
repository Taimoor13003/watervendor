import { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import GlobalStyles from '@mui/material/GlobalStyles'
import Grid from '@mui/material/Grid'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import format from 'date-fns/format'
import addMonths from 'date-fns/addMonths'
import startOfMonth from 'date-fns/startOfMonth'
import DatePicker from 'react-datepicker'

import CustomTextField from 'src/@core/components/mui/text-field'
import DatePickerWrapper from 'src/@core/styles/libs/react-datepicker'
import Icon from 'src/@core/components/icon'
import { authFetch } from 'src/lib/api-client'
import { businessTodayDate } from 'src/lib/calendar-date'

// One line per customer per month: what the month's orders were billed, how much
// is already marked paid, and what is still owed. Built so the office can see at
// a glance what each customer's monthly invoice came to, and print it.

type BillingRow = {
  customerid: number
  name: string
  accountno: string | null
  paymentmode: string | null
  month: string
  orders: number
  bottles: number
  billed: number
  received: number
  balance: number
}

const PRINT_ID = 'monthly-billing-list'
const printStyles = {
  '@media print': {
    'body *': { visibility: 'hidden' },
    [`#${PRINT_ID}, #${PRINT_ID} *`]: { visibility: 'visible' },
    [`#${PRINT_ID}`]: { position: 'absolute', left: 0, top: 0, width: '100%', boxShadow: 'none !important' },
    [`#${PRINT_ID} .MuiTableContainer-root`]: { maxHeight: 'none !important', overflow: 'visible !important' },
    [`#${PRINT_ID} th, #${PRINT_ID} td`]: { padding: '2px 6px !important', fontSize: '10px !important' },
    [`#${PRINT_ID} .no-print`]: { display: 'none !important' },
    '@page': { margin: '10mm' }
  }
} as const

const amount = (value: number) => Number(value || 0).toLocaleString('en-US')

const monthLabel = (month: string) => {
  const [year, m] = month.split('-').map(Number)

  return format(new Date(year, m - 1, 1), 'MMMM yyyy')
}

const totalsOf = (rows: BillingRow[]) =>
  rows.reduce(
    (sum, row) => ({
      bottles: sum.bottles + row.bottles,
      billed: sum.billed + row.billed,
      received: sum.received + row.received,
      balance: sum.balance + row.balance
    }),
    { bottles: 0, billed: 0, received: 0, balance: 0 }
  )

const MonthlyBillingPage = () => {
  // Opens on last month and this month: the bill just sent and the one running.
  const [fromMonth, setFromMonth] = useState<Date | null>(() => addMonths(startOfMonth(businessTodayDate()), -1))
  const [toMonth, setToMonth] = useState<Date | null>(() => startOfMonth(businessTodayDate()))
  const [creditOnly, setCreditOnly] = useState(true)
  const [search, setSearch] = useState('')
  const [data, setData] = useState<BillingRow[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const fromParam = fromMonth ? format(fromMonth, 'yyyy-MM') : ''
  const toParam = toMonth ? format(toMonth, 'yyyy-MM') : ''
  const rangeValid = Boolean(fromParam && toParam && fromParam <= toParam)

  useEffect(() => {
    if (!rangeValid) {
      setData(null)

      return
    }

    let active = true
    setLoading(true)
    setError('')

    const load = async () => {
      try {
        const response = await authFetch(`/api/monthly-billing?from=${fromParam}&to=${toParam}`)
        const body = await response.json()
        if (!response.ok) throw new Error(body.error || 'Could not load the monthly billing')
        if (active) setData(Array.isArray(body.result) ? body.result : [])
      } catch (requestError) {
        if (active) {
          setData(null)
          setError(requestError instanceof Error ? requestError.message : 'Could not load the monthly billing')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    load()

    return () => {
      active = false
    }
  }, [fromParam, toParam, rangeValid, reloadKey])

  const rows = useMemo(() => {
    if (!data) return []
    const term = search.trim().toLowerCase()

    return data
      .filter(row => !creditOnly || String(row.paymentmode || '').trim().toLowerCase() === 'credit')
      .filter(row => !term || [row.name, row.accountno].filter(Boolean).some(v => String(v).toLowerCase().includes(term)))
      .sort((a, b) => a.name.localeCompare(b.name) || a.customerid - b.customerid || a.month.localeCompare(b.month))
  }, [data, creditOnly, search])

  const months = useMemo(() => [...new Set(rows.map(row => row.month))].sort(), [rows])
  const customerCount = useMemo(() => new Set(rows.map(row => row.customerid)).size, [rows])
  const grandTotal = useMemo(() => totalsOf(rows), [rows])

  const periodLabel = rangeValid
    ? fromParam === toParam
      ? monthLabel(fromParam)
      : `${monthLabel(fromParam)} to ${monthLabel(toParam)}`
    : ''

  return (
    <DatePickerWrapper>
      <GlobalStyles styles={printStyles} />
      <Grid container spacing={6}>
        <Grid item xs={12}>
          <Card>
            <CardHeader
              title='Monthly Billing'
              subheader='What each customer was billed per month (by invoice date), with the amount received and still owed.'
            />
            <CardContent>
              <Grid container spacing={4} alignItems='flex-end'>
                <Grid item xs={6} md={2}>
                  <DatePicker
                    selected={fromMonth}
                    onChange={(date: Date | null) => setFromMonth(date)}
                    showMonthYearPicker
                    dateFormat='MMM yyyy'
                    customInput={<CustomTextField fullWidth label='From Month' />}
                  />
                </Grid>
                <Grid item xs={6} md={2}>
                  <DatePicker
                    selected={toMonth}
                    onChange={(date: Date | null) => setToMonth(date)}
                    showMonthYearPicker
                    dateFormat='MMM yyyy'
                    customInput={<CustomTextField fullWidth label='To Month' />}
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <CustomTextField
                    fullWidth
                    label='Search customer'
                    placeholder='Name or account #'
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                  />
                </Grid>
                <Grid item xs={12} md={4} sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                  <FormControlLabel
                    control={<Checkbox checked={creditOnly} onChange={event => setCreditOnly(event.target.checked)} />}
                    label='Only Credit Clients'
                  />
                  <Button
                    variant='contained'
                    startIcon={<Icon icon='tabler:printer' />}
                    onClick={() => window.print()}
                    disabled={!rows.length || loading}
                  >
                    Print
                  </Button>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12}>
          <Card id={PRINT_ID}>
            <CardContent sx={{ pb: 2 }}>
              <Typography variant='h6'>Monthly Billing — {periodLabel}</Typography>
              {data ? (
                <Typography variant='body2' sx={{ color: 'text.secondary' }}>
                  {customerCount} customer{customerCount === 1 ? '' : 's'}
                  {creditOnly ? ' · credit clients only' : ''}
                  {search.trim() ? ` · matching “${search.trim()}”` : ''}
                </Typography>
              ) : null}
            </CardContent>

            {!rangeValid ? (
              <Alert severity='info' sx={{ mx: 5, mb: 4 }}>
                Choose a From and To month (From on or before To).
              </Alert>
            ) : null}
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
            {loading ? (
              <Typography variant='body2' sx={{ px: 5, pb: 4, color: 'text.secondary' }}>
                Loading monthly billing…
              </Typography>
            ) : null}

            {data && !loading ? (
              <TableContainer sx={{ maxHeight: '70vh' }}>
                <Table stickyHeader size='small' aria-label='Monthly billing'>
                  <TableHead>
                    <TableRow>
                      <TableCell>Customer Name</TableCell>
                      <TableCell>Account #</TableCell>
                      <TableCell>Month</TableCell>
                      <TableCell align='right'>Bottles</TableCell>
                      <TableCell align='right'>Billing Amount</TableCell>
                      <TableCell align='right'>Received</TableCell>
                      <TableCell align='right'>Balance</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row, index) => {
                      const firstOfCustomer = index === 0 || rows[index - 1].customerid !== row.customerid

                      return (
                        <TableRow key={`${row.customerid}-${row.month}`} hover>
                          <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {firstOfCustomer ? row.name || `Customer ${row.customerid}` : ''}
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>{firstOfCustomer ? row.accountno : ''}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>{monthLabel(row.month)}</TableCell>
                          <TableCell align='right'>{amount(row.bottles)}</TableCell>
                          <TableCell align='right' sx={{ fontWeight: 600 }}>
                            {amount(row.billed)}
                          </TableCell>
                          <TableCell align='right'>{amount(row.received)}</TableCell>
                          <TableCell align='right' sx={{ color: row.balance > 0 ? 'error.main' : undefined }}>
                            {amount(row.balance)}
                          </TableCell>
                        </TableRow>
                      )
                    })}

                    {rows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>
                          {search.trim() ? 'No customer matches this search.' : 'No billing found for this period.'}
                        </TableCell>
                      </TableRow>
                    ) : null}

                    {/* A total per month when the list spans several months, then the grand total. */}
                    {months.length > 1
                      ? months.map(month => {
                          const total = totalsOf(rows.filter(row => row.month === month))

                          return (
                            <TableRow key={`total-${month}`} sx={{ '& td': { fontWeight: 600, bgcolor: 'action.hover' } }}>
                              <TableCell colSpan={3}>Total {monthLabel(month)}</TableCell>
                              <TableCell align='right'>{amount(total.bottles)}</TableCell>
                              <TableCell align='right'>{amount(total.billed)}</TableCell>
                              <TableCell align='right'>{amount(total.received)}</TableCell>
                              <TableCell align='right'>{amount(total.balance)}</TableCell>
                            </TableRow>
                          )
                        })
                      : null}
                    {rows.length > 0 ? (
                      <TableRow sx={{ '& td': { fontWeight: 700, bgcolor: 'action.selected' } }}>
                        <TableCell colSpan={3}>Grand Total</TableCell>
                        <TableCell align='right'>{amount(grandTotal.bottles)}</TableCell>
                        <TableCell align='right'>{amount(grandTotal.billed)}</TableCell>
                        <TableCell align='right'>{amount(grandTotal.received)}</TableCell>
                        <TableCell align='right'>{amount(grandTotal.balance)}</TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : null}
          </Card>
        </Grid>
      </Grid>
    </DatePickerWrapper>
  )
}

export default MonthlyBillingPage
