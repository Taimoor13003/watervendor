import { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Chip from '@mui/material/Chip'
import Grid from '@mui/material/Grid'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import addMonths from 'date-fns/addMonths'
import endOfMonth from 'date-fns/endOfMonth'
import format from 'date-fns/format'
import startOfMonth from 'date-fns/startOfMonth'
import DatePicker from 'react-datepicker'

import CustomTextField from 'src/@core/components/mui/text-field'
import DatePickerWrapper from 'src/@core/styles/libs/react-datepicker'
import Icon from 'src/@core/components/icon'
import { authFetch } from 'src/lib/api-client'
import { businessToday, businessTodayDate, toCalendarDateString } from 'src/lib/calendar-date'
import { DISPLAY_DATE_FORMAT, formatDisplayDate } from 'src/lib/display-date'
import PrintableList, { PrintColumn } from 'src/views/reports/PrintableList'

// Which customers started in a period, going by their first order.

type NewCustomer = {
  customerid: number
  name: string
  accountno: string | null
  customertype: string | null
  deliveryarea: string | null
  rate: number | null
  startdate: string
}

const PRINT_COLUMNS: PrintColumn[] = [
  { title: 'Customer Name', width: '32%' },
  { title: 'Account No.', width: '12%' },
  { title: 'Type', width: '15%' },
  { title: 'Delivery Area', width: '17%' },
  { title: 'Rate', width: '7%', align: 'right' },
  { title: 'First Order', width: '13%' }
]

const monthLabel = (month: string) => format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1), 'MMM yyyy')

const presets = (): Array<{ label: string; range: [Date, Date] }> => {
  const today = businessTodayDate()
  const year = today.getFullYear()
  const lastMonth = addMonths(today, -1)

  return [
    { label: 'This month', range: [startOfMonth(today), endOfMonth(today)] },
    { label: 'Last month', range: [startOfMonth(lastMonth), endOfMonth(lastMonth)] },
    { label: 'This year', range: [new Date(year, 0, 1), new Date(year, 11, 31)] },
    { label: 'Last year', range: [new Date(year - 1, 0, 1), new Date(year - 1, 11, 31)] },
    { label: 'All customers', range: [new Date(2000, 0, 1), new Date(year, 11, 31)] }
  ]
}

const NewCustomersPage = () => {
  const [ranges] = useState(presets)
  const [from, setFrom] = useState<Date | null>(ranges[0].range[0])
  const [to, setTo] = useState<Date | null>(ranges[0].range[1])
  const [data, setData] = useState<{ result: NewCustomer[]; removed: number } | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const fromDay = from ? toCalendarDateString(from) : ''
  const toDay = to ? toCalendarDateString(to) : ''
  const rangeValid = Boolean(fromDay && toDay && fromDay <= toDay)

  useEffect(() => {
    setData(null)
    setError('')
    if (!rangeValid) return

    let active = true

    const load = async () => {
      try {
        const response = await authFetch(`/api/new-customers?from=${fromDay}&to=${toDay}`)
        // A timeout answers with plain text, not JSON.
        const body = await response.json().catch(() => ({}))
        if (!response.ok || !body.result) throw new Error(body.error || 'Could not load the new customers. Please press Retry.')
        if (active) setData(body)
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load the new customers')
      }
    }

    load()

    return () => {
      active = false
    }
  }, [fromDay, toDay, rangeValid, reloadKey])

  const rows = useMemo(() => data?.result ?? [], [data])
  // How many started in each month (or each year, when the period is long).
  const counts = useMemo(() => {
    const byMonth = new Set(rows.map(row => row.startdate.slice(0, 7))).size <= 12
    const groups = new Map<string, number>()
    for (const row of rows) {
      const key = byMonth ? monthLabel(row.startdate) : row.startdate.slice(0, 4)
      groups.set(key, (groups.get(key) ?? 0) + 1)
    }

    return [...groups]
  }, [rows])

  const periodLabel = `${formatDisplayDate(fromDay)} to ${formatDisplayDate(toDay)}`
  const summary = `${rows.length} new customer${rows.length === 1 ? '' : 's'}`

  return (
    <DatePickerWrapper>
      <PrintableList
        title={`New Customers: ${periodLabel}`}
        subtitle={`${summary} · printed ${formatDisplayDate(businessToday())}`}
        columns={PRINT_COLUMNS}
        rows={rows.map(row => [
          row.name,
          row.accountno ?? '',
          row.customertype ?? '',
          row.deliveryarea ?? '',
          row.rate ?? '-',
          formatDisplayDate(row.startdate)
        ])}
      />
      <Card>
        <CardHeader
          title='New Customers'
          subheader='Customers who started in the period, going by the date of their first order.'
        />
        <CardContent>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 4 }}>
            {ranges.map(({ label, range }) => {
              const selected = toCalendarDateString(range[0]) === fromDay && toCalendarDateString(range[1]) === toDay

              return (
                <Button
                  key={label}
                  size='small'
                  variant={selected ? 'contained' : 'outlined'}
                  onClick={() => {
                    setFrom(range[0])
                    setTo(range[1])
                  }}
                >
                  {label}
                </Button>
              )
            })}
          </Box>
          <Grid container spacing={4} alignItems='flex-end'>
            <Grid item xs={6} md={3}>
              <DatePicker
                selected={from}
                onChange={(date: Date | null) => setFrom(date)}
                dateFormat={DISPLAY_DATE_FORMAT}
                autoComplete='off'
                showMonthDropdown
                showYearDropdown
                dropdownMode='select'
                customInput={<CustomTextField fullWidth label='From' />}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <DatePicker
                selected={to}
                onChange={(date: Date | null) => setTo(date)}
                dateFormat={DISPLAY_DATE_FORMAT}
                autoComplete='off'
                showMonthDropdown
                showYearDropdown
                dropdownMode='select'
                customInput={<CustomTextField fullWidth label='To' />}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <Button
                variant='contained'
                startIcon={<Icon icon='tabler:printer' />}
                onClick={() => window.print()}
                disabled={!rows.length}
              >
                Print
              </Button>
            </Grid>
          </Grid>
        </CardContent>

        {!rangeValid ? (
          <Alert severity='info' sx={{ mx: 5, mb: 4 }}>
            Choose a From and To date (From on or before To).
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
        {rangeValid && !data && !error ? (
          <Typography variant='body2' sx={{ px: 5, pb: 4, color: 'text.secondary' }}>
            Loading new customers…
          </Typography>
        ) : null}

        {data ? (
          <>
            <Box sx={{ px: 5, pb: 4 }}>
              <Typography variant='h6'>{summary}</Typography>
              {data.removed ? (
                <Typography variant='body2' sx={{ color: 'text.secondary' }}>
                  {data.removed} more started in this period but {data.removed === 1 ? 'is' : 'are'} no longer in the
                  customer list.
                </Typography>
              ) : null}
              {counts.length > 1 ? (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mt: 3 }}>
                  {counts.map(([label, count]) => (
                    <Chip key={label} size='small' variant='outlined' label={`${label}: ${count}`} />
                  ))}
                </Box>
              ) : null}
            </Box>
            <TableContainer sx={{ maxHeight: '70vh' }}>
              <Table stickyHeader size='small' aria-label='New customers'>
                <TableHead>
                  <TableRow>
                    <TableCell>Customer Name</TableCell>
                    <TableCell>Account #</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Delivery Area</TableCell>
                    <TableCell align='right'>Rate</TableCell>
                    <TableCell>First Order</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(row => (
                    <TableRow key={row.customerid} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{row.name || `Customer ${row.customerid}`}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.accountno}</TableCell>
                      <TableCell>{row.customertype}</TableCell>
                      <TableCell>{row.deliveryarea}</TableCell>
                      <TableCell align='right'>{row.rate ?? '-'}</TableCell>
                      <TableCell>{formatDisplayDate(row.startdate)}</TableCell>
                    </TableRow>
                  ))}
                  {!rows.length ? (
                    <TableRow>
                      <TableCell colSpan={6} sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>
                        No customer started in this period.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        ) : null}
      </Card>
    </DatePickerWrapper>
  )
}

export default NewCustomersPage
