// src/pages/app/customerinvoice/add2.tsx
import { useEffect, useMemo, useState } from 'react'
import Grid from '@mui/material/Grid'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import DatePicker from 'react-datepicker'
import axios from 'axios'
import { useRouter } from 'next/router'
import DatePickerWrapper from 'src/@core/styles/libs/react-datepicker'
import PreviewCard from 'src/views/apps/invoice/preview/PreviewCard'
import PreviewActions from 'src/views/apps/invoice/preview/PreviewActions'
import toast from 'react-hot-toast'
import { firebaseAuth } from 'src/services/firebase.service'
import BulkWhatsAppDialog from 'src/views/orders/table/BulkWhatsAppDialog'
import DepositInputCard, { DepositInput } from 'src/views/apps/invoice/preview/DepositInputCard'
import { depositsToParam, parseDeposit } from 'src/lib/invoice-deposit'
import CustomTextField from 'src/@core/components/mui/text-field'
import { DISPLAY_DATE_FORMAT } from 'src/lib/display-date'
import { businessToday, businessTodayDate, toCalendarDateString } from 'src/lib/calendar-date'

const NO_DEPOSIT: DepositInput = { bottles: '', rate: '' }

const InvoiceAdd: React.FC = () => {
  const router = useRouter()
  const { customerid, startDate, endDate } = router.query
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [whatsAppOpen, setWhatsAppOpen] = useState(false)
  // Bottle deposits typed in for new customers, by customer id.
  const [depositInputs, setDepositInputs] = useState<Record<string, DepositInput>>({})
  const deposits = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(depositInputs).map(([id, input]) => [id, parseDeposit(input.bottles, input.rate)])
      ),
    [depositInputs]
  )

  // The date printed on these invoices: today in Pakistan, or another day for a
  // customer who wants the bill dated earlier or later. Not saved; it goes on
  // the screen, Print, Download and the WhatsApp PDF.
  const [invoiceDay, setInvoiceDay] = useState<Date | null>(() => businessTodayDate())
  const invoiceDate = toCalendarDateString(invoiceDay) || businessToday()

  // parse out all IDs from the `?customerid=` param (it may be "905,1723" etc)
  const bulkIds = useMemo(
    () => (typeof customerid === 'string' ? customerid.split(',').filter(Boolean) : []),
    [customerid]
  )
  const bulkIdsParam = useMemo(() => bulkIds.join(','), [bulkIds])

  // fetch grouped invoice data for each of those IDs
  const [invoiceData, setInvoiceData] = useState<Record<string, any[]>>({})
  const customerNames = useMemo(
    () => (invoiceData.__customerNames as unknown as Record<string, string>) || {},
    [invoiceData]
  )
  const invoiceNumbers = (invoiceData.__invoiceNumbers as unknown as Record<string, string>) || {}
  const invoiceCustomerIds = useMemo(
    () => bulkIds.filter(id => Array.isArray(invoiceData[id]) && invoiceData[id].length > 0),
    [bulkIds, invoiceData]
  )
  const customersWithoutInvoices = useMemo(
    () => bulkIds.filter(id => !Array.isArray(invoiceData[id]) || invoiceData[id].length === 0),
    [bulkIds, invoiceData]
  )

  useEffect(() => {
    if (!bulkIdsParam || !startDate || !endDate) return

    let active = true
    const fetchData = async () => {
      setLoading(true)
      setLoadError(false)
      try {
        const idToken = await firebaseAuth.currentUser?.getIdToken()
        const resp = await axios.get('/api/invoice', {
          params: {
            customerids: bulkIdsParam,
            startDate,
            endDate
          },
          headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined
        })
        if (active) {
          setInvoiceData(resp.data)
        }
      } catch (err) {
        if (active) {
          setInvoiceData({})
          setLoadError(true)
          toast.error('Could not load the invoices. Please try again.')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    fetchData()

    return () => {
      active = false
    }
  }, [bulkIdsParam, startDate, endDate, reloadKey])

  const handleBulkPrint = () => {
    if (!invoiceCustomerIds.length) return
    const depositsParam = depositsToParam(Object.fromEntries(invoiceCustomerIds.map(id => [id, deposits[id]])))
    router.push(
      `/apps/invoice/print?customerids=${invoiceCustomerIds.join(',')}` +
        `&startdate=${encodeURIComponent(startDate as string)}` +
        `&enddate=${encodeURIComponent(endDate as string)}` +
        (depositsParam ? `&deposits=${depositsParam}` : '') +
        `&invoicedate=${invoiceDate}`
    )
  }

  // Every invoice on this page, in the same order, for one WhatsApp run.
  const whatsAppCustomers = useMemo(
    () =>
      invoiceCustomerIds.map(id => ({
        customerId: Number(id),
        name: customerNames[id] || `Customer ${id}`,
        deposit: deposits[id]
      })),
    [invoiceCustomerIds, customerNames, deposits]
  )

  if (loading) {
    return <div>Loading...</div>
  }

  // A failed request is not the same as "no orders": say so instead of listing
  // every customer as having nothing to invoice.
  if (loadError) {
    return (
      <Alert
        severity='error'
        sx={{ m: 2 }}
        action={
          <Button color='inherit' size='small' onClick={() => setReloadKey(key => key + 1)}>
            Retry
          </Button>
        }
      >
        Could not load the invoices. Please try again.
      </Alert>
    )
  }

  return (
    <DatePickerWrapper sx={{ '& .react-datepicker-wrapper': { width: 'auto' } }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 2, mb: 4, ml: 2 }}>
        <Box sx={{ width: 200 }}>
          <DatePicker
            selected={invoiceDay}
            onChange={(date: Date | null) => setInvoiceDay(date || businessTodayDate())}
            dateFormat={DISPLAY_DATE_FORMAT}
            popperPlacement='bottom-start'
            customInput={<CustomTextField fullWidth label='Invoice Date' id='invoice-date' />}
          />
        </Box>
        <Button variant='contained' onClick={handleBulkPrint} disabled={!invoiceCustomerIds.length}>
          Print {invoiceCustomerIds.length} Invoice{invoiceCustomerIds.length === 1 ? '' : 's'}
        </Button>
        <Button
          variant='contained'
          color='success'
          onClick={() => setWhatsAppOpen(true)}
          disabled={!invoiceCustomerIds.length}
        >
          Send {invoiceCustomerIds.length} on WhatsApp
        </Button>
      </Box>

      {customersWithoutInvoices.length > 0 ? (
        <Alert severity='info' sx={{ mb: 4, ml: 2 }}>
          No invoiceable orders were found for customer ID{customersWithoutInvoices.length === 1 ? '' : 's'}{' '}
          {customersWithoutInvoices.map(id => `${customerNames[id] || 'Unknown customer'} (${id})`).join(', ')} between{' '}
          {startDate} and {endDate}. They will not be included in printing.
        </Alert>
      ) : null}

      <Grid container spacing={6}>
        {bulkIds.map(id => (
          <Grid container item xs={12} key={id} spacing={2}>
            {Array.isArray(invoiceData[id]) && invoiceData[id].length > 0 ? (
              <>
                <Grid item xl={9} md={8} xs={12}>
                  <PreviewCard
                    data={invoiceData[id]}
                    invoiceNumber={invoiceNumbers[id]}
                    deposit={deposits[id]}
                    invoiceDate={invoiceDate}
                  />
                </Grid>
                <Grid item xl={3} md={4} xs={12}>
                  <PreviewActions
                    id={id}
                    startDate={startDate}
                    endDate={endDate}
                    deposit={deposits[id]}
                    invoiceDate={invoiceDate}
                    toggleAddPaymentDrawer={() => {
                      /*…*/
                    }}
                    toggleSendInvoiceDrawer={() => {
                      /*…*/
                    }}
                  />
                  <DepositInputCard
                    customerName={customerNames[id] || `Customer ${id}`}
                    value={depositInputs[id] || NO_DEPOSIT}
                    onChange={value => setDepositInputs(current => ({ ...current, [id]: value }))}
                  />
                </Grid>
              </>
            ) : null}
          </Grid>
        ))}
      </Grid>

      <BulkWhatsAppDialog
        open={whatsAppOpen}
        onClose={() => setWhatsAppOpen(false)}
        customers={whatsAppCustomers}
        startDate={typeof startDate === 'string' ? startDate : ''}
        endDate={typeof endDate === 'string' ? endDate : ''}
        invoiceDate={invoiceDate}
      />
    </DatePickerWrapper>
  )
}

export default InvoiceAdd
