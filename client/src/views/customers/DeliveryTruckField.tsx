import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControl from '@mui/material/FormControl'
import InputLabel from '@mui/material/InputLabel'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import toast from 'react-hot-toast'

import CustomTextField from 'src/@core/components/mui/text-field'
import { authFetch } from 'src/lib/api-client'
import type { DeliveryTruck } from 'src/lib/delivery-trucks'

type Props = { trucks: DeliveryTruck[]; value: string; onChange: (truckid: string) => void }

const DeliveryTruckField = ({ trucks, value, onChange }: Props) => {
  // Added here without reloading the page, so the rest of the form stays filled in.
  const [added, setAdded] = useState<DeliveryTruck[]>([])
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

  const addTruck = async () => {
    setSaving(true)
    try {
      const response = await authFetch('/api/delivery-trucks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || !body.truck) throw new Error(body.error || 'Failed to add the truck')
      setAdded(list => [...list, body.truck])
      onChange(String(body.truck.id))
      setOpen(false)
      setName('')
      toast.success('Truck added!')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to add the truck')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
      <FormControl fullWidth>
        <InputLabel id='delivery-truck-label'>Delivery Truck</InputLabel>
        <Select
          labelId='delivery-truck-label'
          name='truckid'
          label='Delivery Truck'
          value={value}
          onChange={event => onChange(event.target.value)}
        >
          <MenuItem value=''>None</MenuItem>
          {[...trucks, ...added].map(truck => (
            <MenuItem key={truck.id} value={String(truck.id)}>
              {truck.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <Button variant='outlined' onClick={() => setOpen(true)} sx={{ flexShrink: 0 }}>
        Add Truck
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)}>
        <DialogTitle>Add New Delivery Truck</DialogTitle>
        <DialogContent>
          <CustomTextField
            autoFocus
            fullWidth
            label='Truck Name or Number'
            value={name}
            onChange={event => setName(event.target.value)}
            inputProps={{ maxLength: 50 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant='contained' onClick={addTruck} disabled={saving || !name.trim()}>
            {saving ? 'Adding...' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default DeliveryTruckField
