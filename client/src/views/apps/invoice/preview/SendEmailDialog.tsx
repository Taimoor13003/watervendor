import { useEffect, useState } from 'react'
import axios from 'axios'

import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'

import CustomTextField from 'src/@core/components/mui/text-field'
import { firebaseAuth } from 'src/services/firebase.service'
import { apiErrorMessage } from 'src/lib/api-error'
import { InvoiceDeposit } from 'src/lib/invoice-deposit'
import { buildMailtoLink, buildOutlookWebLink, isEmailList } from 'src/lib/invoice-email'

interface Props {
  open: boolean
  onClose: () => void
  customerId: string | null
  startDate: any
  endDate: any
  // Typed in on the invoice screen: carried in the message and the PDF link.
  deposit?: InvoiceDeposit | null
  invoiceDate?: string | null
}

// The same bill as the WhatsApp message (figures, deposit, private PDF link),
// as an email the client sends from Outlook.
const SendEmailDialog = ({ open, onClose, customerId, startDate, endDate, deposit, invoiceDate }: Props) => {
  const depositParam = deposit ? `${deposit.bottles}:${deposit.rate}` : ''
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [customerName, setCustomerName] = useState<string | null>(null)
  const [storedEmail, setStoredEmail] = useState<string | null>(null)
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!open || !customerId || !startDate || !endDate) return

    let active = true
    setLoading(true)
    setError(null)

    const load = async () => {
      try {
        const idToken = await firebaseAuth.currentUser?.getIdToken()
        const resp = await axios.get('/api/invoice/whatsapp', {
          params: {
            customerid: customerId,
            startdate: startDate,
            enddate: endDate,
            ...(depositParam ? { deposit: depositParam } : {}),
            ...(invoiceDate ? { invoicedate: invoiceDate } : {})
          },
          headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined
        })
        if (!active) return
        setCustomerName(resp.data?.customerName || null)
        setStoredEmail(resp.data?.email || null)
        setTo(resp.data?.email || '')
        setSubject(resp.data?.emailSubject || 'Rivielle invoice')
        setMessage(resp.data?.message || '')
      } catch (err: any) {
        if (!active) return
        setError(apiErrorMessage(err, 'The email could not be prepared.'))
      } finally {
        if (active) setLoading(false)
      }
    }

    load()

    return () => {
      active = false
    }
  }, [open, customerId, startDate, endDate, depositParam, invoiceDate])

  const canSend = isEmailList(to) && Boolean(message)

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth='sm'>
      <DialogTitle>Send bill by email</DialogTitle>
      <DialogContent>
        {loading ? <Typography>Preparing the email…</Typography> : null}

        {error ? <Alert severity='error'>{error}</Alert> : null}

        {!loading && !error ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4, pt: 2 }}>
            {customerName ? <Typography variant='body2'>Bill for {customerName}</Typography> : null}

            <CustomTextField
              fullWidth
              label='To'
              value={to}
              onChange={event => setTo(event.target.value)}
              placeholder='accounts@company.com'
              helperText='Separate several addresses with a semicolon (;).'
            />

            {!isEmailList(to) ? (
              <Alert severity='warning'>
                {to.trim()
                  ? 'Enter a valid email address above.'
                  : storedEmail
                  ? 'Enter an email address above.'
                  : 'This customer has no email address saved. Enter one above.'}
              </Alert>
            ) : null}

            <CustomTextField fullWidth label='Subject' value={subject} onChange={event => setSubject(event.target.value)} />

            <CustomTextField
              fullWidth
              multiline
              minRows={8}
              label='Message'
              value={message}
              onChange={event => setMessage(event.target.value)}
            />

            <Alert severity='info'>
              Open in Outlook opens a new email in Outlook (riviellewater@hotmail.com) with all of this filled in,
              including a private link to the invoice PDF (valid for 90 days). Press Send there to deliver it. Email
              program uses the email app set up on this computer, if there is one.
            </Alert>
          </Box>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button color='secondary' onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant='outlined'
          disabled={!canSend || loading}
          onClick={() => {
            window.location.href = buildMailtoLink(to, subject, message)
          }}
        >
          Email program
        </Button>
        <Button
          variant='contained'
          disabled={!canSend || loading}
          onClick={() => window.open(buildOutlookWebLink(to, subject, message), '_blank', 'noopener')}
        >
          Open in Outlook
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default SendEmailDialog
