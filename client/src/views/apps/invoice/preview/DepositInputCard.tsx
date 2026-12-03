import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Typography from '@mui/material/Typography'

import CustomTextField from 'src/@core/components/mui/text-field'
import { depositTotal, parseDeposit } from 'src/lib/invoice-deposit'

export type DepositInput = { bottles: string; rate: string }

const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Optional: a new customer pays a bottle deposit, which goes on this invoice
// with a note that it is fully refundable. Left empty, the invoice is the
// regular one.
const DepositInputCard = ({
  customerName,
  value,
  onChange
}: {
  customerName: string
  value: DepositInput
  onChange: (value: DepositInput) => void
}) => {
  const deposit = parseDeposit(value.bottles, value.rate)
  const started = Boolean(value.bottles.trim() || value.rate.trim())

  return (
    <Card sx={{ mt: 4 }} aria-label={`Deposit for ${customerName}`}>
      <CardContent>
        <Typography sx={{ fontWeight: 600, mb: 1 }}>Deposit (optional)</Typography>
        <Typography variant='body2' sx={{ color: 'text.secondary', mb: 3 }}>
          For a new customer. Printed on this invoice only, not saved.
        </Typography>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <CustomTextField
            fullWidth
            label='No. of Bottles'
            inputProps={{ inputMode: 'numeric' }}
            value={value.bottles}
            onChange={event => onChange({ ...value, bottles: event.target.value })}
          />
          <CustomTextField
            fullWidth
            label='Rate'
            inputProps={{ inputMode: 'decimal' }}
            value={value.rate}
            onChange={event => onChange({ ...value, rate: event.target.value })}
          />
        </Box>
        {deposit ? (
          <Typography sx={{ mt: 3 }}>
            Total deposit: Rs.<b>{money(depositTotal(deposit))}</b>
          </Typography>
        ) : started ? (
          <Typography variant='body2' color='error' sx={{ mt: 3 }}>
            Enter whole bottles and a rate above zero.
          </Typography>
        ) : null}
        {started ? (
          <Button size='small' sx={{ mt: 2 }} onClick={() => onChange({ bottles: '', rate: '' })}>
            Remove deposit
          </Button>
        ) : null}
      </CardContent>
    </Card>
  )
}

export default DepositInputCard
