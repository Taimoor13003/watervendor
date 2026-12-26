import { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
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
import type { DeliveryTruck } from 'src/lib/delivery-trucks'
import { formatDisplayDate } from 'src/lib/display-date'
import type { TruckCustomer } from 'src/pages/api/customers-by-truck'
import PrintableList, { PrintColumn } from 'src/views/reports/PrintableList'

// Which customers each delivery truck serves.

const PRINT_COLUMNS: PrintColumn[] = [
  { title: 'Customer Name', width: '21%' },
  { title: 'A/C No.', width: '9%' },
  { title: 'Area', width: '12%' },
  { title: 'Address', width: '21%' },
  { title: 'Phone', width: '15%' },
  { title: 'Bottles', width: '8%', align: 'right' },
  { title: 'Truck', width: '10%' }
]

const ALL = 'all'
const NONE = 'none'

const CustomersByTruckPage = () => {
  const [data, setData] = useState<{ trucks: DeliveryTruck[]; customers: TruckCustomer[] } | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [truck, setTruck] = useState(ALL)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let active = true
    setError('')
    setData(null)

    const load = async () => {
      try {
        const response = await authFetch('/api/customers-by-truck')
        // A timeout answers with plain text, not JSON.
        const body = await response.json().catch(() => ({}))
        if (!response.ok || !body.customers) throw new Error(body.error || 'Could not load the customers. Please press Retry.')
        if (active) setData(body)
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load the customers')
      }
    }

    load()

    return () => {
      active = false
    }
  }, [reloadKey])

  const truckNames = useMemo(() => new Map((data?.trucks ?? []).map(({ id, name }) => [id, name])), [data])
  const counts = useMemo(() => {
    const byTruck = new Map<string, number>()
    for (const { truckid } of data?.customers ?? []) {
      const key = truckid === null ? NONE : String(truckid)
      byTruck.set(key, (byTruck.get(key) ?? 0) + 1)
    }

    return byTruck
  }, [data])

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase()

    return (data?.customers ?? [])
      .filter(row => truck === ALL || (row.truckid === null ? NONE : String(row.truckid)) === truck)
      .filter(row => !term || [row.name, row.accountno, row.area].some(value => String(value ?? '').toLowerCase().includes(term)))
  }, [data, truck, search])

  const truckName = (row: TruckCustomer) => (row.truckid === null ? '-' : truckNames.get(row.truckid) ?? '-')
  const heading = truck === ALL ? 'All customers' : truck === NONE ? 'No truck assigned' : truckNames.get(Number(truck)) ?? ''
  const summary = `${heading}: ${rows.length} customer${rows.length === 1 ? '' : 's'}${
    search.trim() ? ` matching "${search.trim()}"` : ''
  }`

  return (
    <>
      <PrintableList
        title='Customers by Truck'
        subtitle={`${summary} · printed ${formatDisplayDate(businessToday())}`}
        columns={PRINT_COLUMNS}
        rows={rows.map(row => [
          row.name,
          row.accountno ?? '',
          row.area ?? '',
          row.address ?? '',
          row.telephone ?? '',
          row.bottles ?? '',
          truckName(row)
        ])}
      />
      <Card>
        <CardHeader
          title='Customers by Truck'
          subheader="The customers each delivery truck serves. Set a customer's truck on their Edit Customer form."
        />
        <CardContent>
          <Grid container spacing={4} alignItems='flex-end'>
            <Grid item xs={12} md={4}>
              <CustomTextField
                select
                fullWidth
                label='Delivery Truck'
                value={truck}
                onChange={event => setTruck(event.target.value)}
              >
                <MenuItem value={ALL}>All customers ({data?.customers.length ?? 0})</MenuItem>
                {(data?.trucks ?? []).map(({ id, name }) => (
                  <MenuItem key={id} value={String(id)}>
                    {name} ({counts.get(String(id)) ?? 0})
                  </MenuItem>
                ))}
                <MenuItem value={NONE}>No truck assigned ({counts.get(NONE) ?? 0})</MenuItem>
              </CustomTextField>
            </Grid>
            <Grid item xs={12} md={4}>
              <CustomTextField
                fullWidth
                label='Search customer'
                placeholder='Name, account # or area'
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={4}>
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
            Loading customers…
          </Typography>
        ) : null}

        {data ? (
          <>
            <Typography variant='body2' sx={{ px: 5, pb: 3, color: 'text.secondary' }}>
              {summary}
            </Typography>
            <TableContainer sx={{ maxHeight: '70vh' }}>
              <Table stickyHeader size='small' aria-label='Customers by truck'>
                <TableHead>
                  <TableRow>
                    <TableCell>Customer Name</TableCell>
                    <TableCell>Account #</TableCell>
                    <TableCell>Area</TableCell>
                    <TableCell>Address</TableCell>
                    <TableCell>Phone</TableCell>
                    <TableCell align='right'>Bottles</TableCell>
                    <TableCell>Truck</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(row => (
                    <TableRow key={row.customerid} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{row.name || `Customer ${row.customerid}`}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.accountno}</TableCell>
                      <TableCell>{row.area}</TableCell>
                      <TableCell>{row.address}</TableCell>
                      <TableCell>{row.telephone}</TableCell>
                      <TableCell align='right'>{row.bottles}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{truckName(row)}</TableCell>
                    </TableRow>
                  ))}
                  {!rows.length ? (
                    <TableRow>
                      <TableCell colSpan={7} sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>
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

export default CustomersByTruckPage
