import Box from '@mui/material/Box'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'

import { InvoiceDeposit, depositTotal } from 'src/lib/invoice-deposit'

// Amounts print like the desktop invoice: 1,320.00
const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// The new customer's bottle deposit, under the water bill. The class names
// pick up the paper invoice's print styles in PrintPage, so it prints in the
// same type and rules as the INVOICE DETAILS table above it.
export const InvoiceDepositSection = ({ deposit }: { deposit: InvoiceDeposit }) => (
  <Box className='inv-deposit' sx={{ mt: 4, breakInside: 'avoid' }}>
    <Box className='inv-title' sx={{ textAlign: 'center', border: '1px solid rgba(0,0,0,0.7)', py: 1, mb: 1 }}>
      <Typography letterSpacing={4} fontWeight={700}>
        DEPOSIT DETAILS
      </Typography>
    </Box>
    <Table
      className='inv-table'
      size='small'
      sx={{
        '& th, & td': { color: '#000', borderBottom: 'none', py: 0.5, px: 1 },
        '& th': { textTransform: 'none', letterSpacing: 0, fontSize: '0.875rem', borderBottom: '2px solid #000' }
      }}
    >
      <TableHead>
        <TableRow>
          <TableCell>
            <b>Description</b>
          </TableCell>
          <TableCell align='right'>
            <b>No. of Bottles</b>
          </TableCell>
          <TableCell align='right'>
            <b>Rate</b>
          </TableCell>
          <TableCell align='right'>
            <b>Total</b>
          </TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        <TableRow>
          <TableCell>Bottle deposit</TableCell>
          <TableCell align='right'>{deposit.bottles}</TableCell>
          <TableCell align='right'>{money(deposit.rate)}</TableCell>
          <TableCell align='right'>{money(depositTotal(deposit))}</TableCell>
        </TableRow>
        <TableRow className='inv-total' sx={{ '& td': { borderTop: '2px solid #000', borderBottom: '2px solid #000' } }}>
          <TableCell>
            <b>TOTAL DEPOSIT</b>
          </TableCell>
          <TableCell align='right'>
            <b>{deposit.bottles}</b>
          </TableCell>
          <TableCell />
          <TableCell align='right'>
            <b>{money(depositTotal(deposit))}</b>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <Typography className='inv-refundable' sx={{ mt: 1, fontStyle: 'italic' }}>
      Total deposit is fully refundable.
    </Typography>
  </Box>
)

// "Total amount due is Rs.X only." With a deposit, X is the water bill plus
// the deposit, and the line says how it adds up.
export const InvoiceAmountDue = ({ water, deposit }: { water: number; deposit?: InvoiceDeposit | null }) => {
  if (!deposit) {
    return (
      <Typography>
        Total amount due is Rs.<b>{money(water)}</b> only.
      </Typography>
    )
  }
  const refundable = depositTotal(deposit)

  return (
    <Typography>
      Total amount due is Rs.<b>{money(water + refundable)}</b> only (water Rs.{money(water)} + refundable deposit Rs.
      {money(refundable)}).
    </Typography>
  )
}
