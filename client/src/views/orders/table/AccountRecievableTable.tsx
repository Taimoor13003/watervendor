import React, { useEffect, useState, ChangeEvent } from 'react'
import { Alert, Button, Card, CardHeader, GlobalStyles, Portal, Typography, Box, Grid } from '@mui/material'
import { DataGrid, GridColDef, GridRenderCellParams } from '@mui/x-data-grid'
import DatePickerWrapper from 'src/@core/styles/libs/react-datepicker'
import QuickSearchToolbar from 'src/views/table/data-grid/QuickSearchToolbar'
import CircularProgress from '@mui/material/CircularProgress'
import { firebaseAuth } from 'src/services/firebase.service'
import { authFetch } from 'src/lib/api-client'
import { formatDisplayDate } from 'src/lib/display-date'
import Icon from 'src/@core/components/icon'

// Print sends a plain list of every customer (not just the grid's current page)
// to the printer. The list sits directly under <body> so the rest of the app can
// be switched off with display:none, leaving no blank pages behind.
const PRINT_ID = 'accounts-receivable-print'
const printStyles = {
  [`#${PRINT_ID}`]: { display: 'none' },
  '@media print': {
    [`body > *:not(#${PRINT_ID})`]: { display: 'none !important' },
    [`#${PRINT_ID}`]: { display: 'block !important' },
    '@page': { size: 'A4 portrait', margin: 0 }
  }
} as const

// The white space round the list is made by the page itself, not by @page
// margins: Chrome drops @page margins as soon as the print dialog's Margins is
// anything but Default, and it remembers the last choice (the Delivery Tickets
// print uses none). The list then started at the very edge of the sheet, where
// the office printer cannot print: the heading and the start of "Total" were cut.
const PAGE_PADDING = '14mm 15mm 0'

// His sheets also print only as far as about 262 mm down (A4 is 297 mm), which
// lost ~5 customers a page. The top space, heading, 35 rows and the Total row end
// near 250 mm, and the next page starts by itself.
const ROWS_PER_PAGE = 35

const cell = { border: '1px solid #999', padding: '3px 6px', fontSize: '11px' } as const

const money = (value: unknown) =>
  Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

interface AccountRecievableTableProps {
  month: string
  year: string
}

const AccountRecievableTable: React.FC<AccountRecievableTableProps> = ({ month, year }) => {
  const [rows, setRows] = useState<any[]>([])
  const [searchText, setSearchText] = useState<string>('')
  const [filteredRows, setFilteredRows] = useState<any[]>([])
  const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: 10 })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchAccountsReceivable = async () => {
      setLoading(true)
      setError('')
      setRows([])
      setFilteredRows([])
      try {
        const idToken = await firebaseAuth.currentUser?.getIdToken()
        const res = await authFetch(`/api/accountsreceivable?month=${month}&year=${year}`, {
          headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined
        })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error || 'Unable to load accounts receivable')

        const result = Array.isArray(body.result) ? body.result : []
        // A–Z by customer name (screen and printout), so a customer is easy to find.
        const nameOf = (item: any) => [item.firstname, item.lastname].filter(Boolean).join(' ').trim()
        result.sort(
          (a: any, b: any) =>
            nameOf(a).localeCompare(nameOf(b), 'en', { sensitivity: 'base', numeric: true }) ||
            String(a.accountno || '').localeCompare(String(b.accountno || ''), 'en', { numeric: true })
        )
        const dataWithId = result.map((item: any, index: number) => ({
          id: index + 1,
          ...item
        }))
        setRows(dataWithId)
        setFilteredRows(dataWithId)
      } catch (err) {
        console.error('Error fetching accounts receivable:', err)
        setError(err instanceof Error ? err.message : 'Unable to load accounts receivable')
      } finally {
        setLoading(false)
      }
    }

    fetchAccountsReceivable()
  }, [month, year])

  const handleSearch = (value: string) => {
    setSearchText(value)
    const lowerValue = value.toLowerCase()
    const filtered = rows.filter(row =>
      Object.values(row).some(field => String(field).toLowerCase().includes(lowerValue))
    )
    setFilteredRows(value.length ? filtered : rows)
  }

  const columns: GridColDef[] = [
    {
      flex: 0.25,
      minWidth: 200,
      field: 'firstname',
      headerName: 'Customer Name',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2' sx={{ color: 'text.primary', fontWeight: 600 }}>
          {params.row.firstname} {params.row.lastname}
        </Typography>
      )
    },
    {
      flex: 0.2,
      minWidth: 120,
      field: 'accountno',
      headerName: 'Account No.'
    },
    {
      flex: 0.2,
      minWidth: 120,
      field: 'ordercount',
      headerName: 'Unpaid Deliveries',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2'>{params.row.ordercount || 0}</Typography>
      )
    },
    {
      flex: 0.2,
      minWidth: 120,
      field: 'firstinvoicedate',
      headerName: 'First Invoice Date',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2'>
          {formatDisplayDate(params.row.firstinvoicedate, '-')}
        </Typography>
      )
    },
    {
      flex: 0.2,
      minWidth: 150,
      field: 'balance',
      headerName: 'Amount Due',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2' sx={{ fontWeight: 700 }}>
          {Number(params.row.balance || 0).toFixed(2)}
        </Typography>
      )
    }
  ]

  const totalDue = filteredRows.reduce((sum, row) => sum + Number(row.balance || 0), 0)
  const totalDeliveries = filteredRows.reduce((sum, row) => sum + Number(row.ordercount || 0), 0)

  const printPages: any[][] = []
  for (let start = 0; start < filteredRows.length; start += ROWS_PER_PAGE) {
    printPages.push(filteredRows.slice(start, start + ROWS_PER_PAGE))
  }
  const printedOn = formatDisplayDate(new Date())

  const printList = (
    <div id={PRINT_ID}>
      {printPages.map((pageRows, pageIndex) => {
        const isLast = pageIndex === printPages.length - 1

        return (
          <div
            key={pageIndex}
            style={{
              fontFamily: 'Arial, sans-serif',
              color: '#000',
              boxSizing: 'border-box',
              padding: PAGE_PADDING,
              breakAfter: isLast ? 'auto' : 'page',
              pageBreakAfter: isLast ? 'auto' : 'always'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <div style={{ fontSize: '16px', fontWeight: 700 }}>
                Customers Due for {month} {year}
              </div>
              <div style={{ fontSize: '11px' }}>
                Page {pageIndex + 1} of {printPages.length}
              </div>
            </div>
            <div style={{ fontSize: '11px', margin: '2px 0 8px' }}>
              {filteredRows.length} customer{filteredRows.length === 1 ? '' : 's'}
              {searchText ? ` matching "${searchText}"` : ''} · printed {printedOn}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...cell, textAlign: 'right' }}>#</th>
                  <th style={{ ...cell, textAlign: 'left' }}>Customer Name</th>
                  <th style={{ ...cell, textAlign: 'left' }}>Account No.</th>
                  <th style={{ ...cell, textAlign: 'right' }}>Unpaid Deliveries</th>
                  <th style={{ ...cell, textAlign: 'left' }}>First Invoice Date</th>
                  <th style={{ ...cell, textAlign: 'right' }}>Amount Due</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row, index) => (
                  <tr key={row.id}>
                    <td style={{ ...cell, textAlign: 'right' }}>{pageIndex * ROWS_PER_PAGE + index + 1}</td>
                    <td style={cell}>{[row.firstname, row.lastname].filter(Boolean).join(' ')}</td>
                    <td style={cell}>{row.accountno}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{row.ordercount || 0}</td>
                    <td style={cell}>{formatDisplayDate(row.firstinvoicedate, '-')}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{money(row.balance)}</td>
                  </tr>
                ))}
                {isLast ? (
                  <tr style={{ fontWeight: 700 }}>
                    <td style={cell} colSpan={3}>
                      Total
                    </td>
                    <td style={{ ...cell, textAlign: 'right' }}>{totalDeliveries}</td>
                    <td style={cell}></td>
                    <td style={{ ...cell, textAlign: 'right' }}>{money(totalDue)}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )
      })}
    </div>
  )

  return (
    <Card>
      <GlobalStyles styles={printStyles} />
      {!loading && !error ? <Portal>{printList}</Portal> : null}
      <DatePickerWrapper>
        <CardHeader
          title={`Customers Due for ${month} ${year}`}
          action={
            <Button
              variant='contained'
              startIcon={<Icon icon='tabler:printer' />}
              onClick={() => window.print()}
              disabled={loading || Boolean(error) || filteredRows.length === 0}
            >
              Print
            </Button>
          }
        />
        <Grid container paddingX={5} display='flex' justifyContent={'space-between'}>
          <Box></Box>
        </Grid>

        {loading ? (
          <Box display='flex' justifyContent='center' my={4}>
            <CircularProgress />
          </Box>
        ) : error ? (
          <Box mx={5} mb={3}>
            <Alert severity='error'>{error}</Alert>
          </Box>
        ) : (
          <DataGrid
            autoHeight
            rows={filteredRows}
            columns={columns}
            pageSizeOptions={[7, 10, 25, 50]}
            paginationModel={paginationModel}
            onPaginationModelChange={setPaginationModel}
            slots={{ toolbar: QuickSearchToolbar }}
            localeText={{ noRowsLabel: 'No customers have unpaid bills for this month.' }}
            sx={{ '& .MuiSvgIcon-root': { fontSize: '1.125rem' } }}
            slotProps={{
              baseButton: {
                size: 'medium',
                variant: 'outlined'
              },
              toolbar: {
                value: searchText,
                clearSearch: () => handleSearch(''),
                onChange: (event: ChangeEvent<HTMLInputElement>) => handleSearch(event.target.value)
              }
            }}
          />
        )}
      </DatePickerWrapper>
    </Card>
  )
}

export default AccountRecievableTable
