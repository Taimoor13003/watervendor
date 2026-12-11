import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormGroup from '@mui/material/FormGroup'
import Typography from '@mui/material/Typography'
import { DELIVERY_DAYS, DeliveryDayKey } from 'src/lib/delivery-days'

type Props = {
  value: DeliveryDayKey[]
  onChange: (days: DeliveryDayKey[]) => void
}

// Sunday-to-Saturday ticks, like the desktop app's delivery-days window. A
// ticked day means the customer's delivery ticket prints on that day.
const DeliveryDaysField = ({ value, onChange }: Props) => {
  const selected = new Set(value)
  const allOn = selected.size === DELIVERY_DAYS.length

  const toggle = (key: DeliveryDayKey, checked: boolean) => {
    const next = new Set(selected)
    if (checked) next.add(key)
    else next.delete(key)
    onChange(DELIVERY_DAYS.filter(day => next.has(day.key)).map(day => day.key))
  }

  return (
    <Box data-testid='delivery-days'>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Typography variant='body2' sx={{ fontWeight: 600 }}>
          Delivery Days
        </Typography>
        <Button size='small' onClick={() => onChange(allOn ? [] : DELIVERY_DAYS.map(day => day.key))}>
          {allOn ? 'Clear all' : 'Every day'}
        </Button>
      </Box>
      <FormGroup row>
        {DELIVERY_DAYS.map(day => (
          <FormControlLabel
            key={day.key}
            label={day.label}
            control={<Checkbox checked={selected.has(day.key)} onChange={(_, checked) => toggle(day.key, checked)} />}
          />
        ))}
      </FormGroup>
      <Typography variant='caption' color='text.secondary'>
        {value.length
          ? 'A delivery ticket prints for this customer on each ticked day.'
          : 'No days ticked: no delivery tickets print for this customer.'}
      </Typography>
    </Box>
  )
}

export default DeliveryDaysField
