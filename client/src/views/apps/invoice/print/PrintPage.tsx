// src/views/apps/invoice/print/PrintPage.tsx
import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useRouter } from 'next/router'
import axios from 'axios'
import { format } from 'date-fns'
import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'

import Box from '@mui/material/Box'
import Grid from '@mui/material/Grid'
import Typography from '@mui/material/Typography'
import Table from '@mui/material/Table'
import TableHead from '@mui/material/TableHead'
import TableBody from '@mui/material/TableBody'
import TableRow from '@mui/material/TableRow'
import TableCell from '@mui/material/TableCell'
import { styled } from '@mui/material/styles'
import { GlobalStyles } from '@mui/material'
import { formatDisplayDate } from 'src/lib/display-date'
import { firebaseAuth } from 'src/services/firebase.service'
import { depositsFromParam } from 'src/lib/invoice-deposit'
import { formatInvoiceDate, parseInvoiceDate } from 'src/lib/invoice-date'
import { businessToday } from 'src/lib/calendar-date'
import { InvoiceAmountDue, InvoiceDepositSection } from 'src/views/apps/invoice/InvoiceDepositSection'

const MUITableCell = styled(TableCell)(({ theme }) => ({
  borderBottom: 0,
  padding: theme.spacing(1),
  fontSize: theme.typography.body1.fontSize
}))

// Paper invoices go on Rivielle letterhead, which already carries the logos at
// the top and the address band at the bottom. Each sheet keeps its text inside
// the blank part of the letterhead (a long invoice runs on to a second sheet
// instead of under the address band), and the type follows the desktop RMS
// invoice: small black serif text with bold sans headings. Screen, Download
// and the WhatsApp PDF are unchanged.
//
// That space is made by the page itself, not by @page margins: Chrome drops
// @page margins as soon as the print dialog's Margins is anything but Default,
// and it remembers the last choice (the Delivery Tickets print uses none), so
// the invoice came out at the very top edge of the sheet. The sheet table's
// header and footer rows are blank spacers Chrome repeats on every sheet.
const LETTERHEAD_TOP = '46mm'
const LETTERHEAD_BOTTOM = '34mm'
const SIDE_MARGIN = '14mm'
const SERIF = '"Times New Roman", Times, serif'
const SANS = 'Arial, Helvetica, sans-serif'
const printStyles = {
  '@page': { size: 'A4', margin: 0 },
  '.inv-sheet': { width: '100%', borderCollapse: 'collapse', borderSpacing: 0 },
  '.inv-sheet > tbody > tr > td': { padding: 0, verticalAlign: 'top' },
  '.inv-sheet > thead, .inv-sheet > tfoot': { display: 'none' },
  '@media print': {
    'html, body': { margin: 0, padding: 0, backgroundColor: '#fff' },
    '.invoice-print': { padding: `0 ${SIDE_MARGIN} !important` },
    '.inv-sheet > thead': { display: 'table-header-group' },
    '.inv-sheet > tfoot': { display: 'table-footer-group' },
    '.inv-sheet > thead td, .inv-sheet > tfoot td': { padding: 0, border: 'none' },
    '.inv-sheet-top': { height: LETTERHEAD_TOP },
    '.inv-sheet-bottom': { height: LETTERHEAD_BOTTOM },
    // Two classes, so this beats MUI's own one-class font and colour rules.
    '.invoice-print .invoice-block, .invoice-print .invoice-block *': {
      color: '#000 !important',
      fontFamily: SERIF,
      fontSize: '10.5pt',
      lineHeight: 1.3,
      WebkitPrintColorAdjust: 'exact',
      printColorAdjust: 'exact'
    },
    // One sheet per invoice: a new invoice starts a new sheet, nothing after the last.
    '.invoice-block': { margin: '0 !important', padding: '0 !important', position: 'static !important' },
    '.invoice-block + .invoice-block': { breakBefore: 'page' },
    '.invoice-logos, .page-footer': { display: 'none !important' },
    '.invoice-print .inv-name, .invoice-print .inv-name *': { fontFamily: SANS, fontSize: '11pt', fontWeight: 700 },
    '.invoice-print .inv-address': { fontSize: '10pt', lineHeight: 1.25 },
    '.invoice-print .inv-date, .invoice-print .inv-date *': { fontSize: '11pt', fontWeight: 700, marginTop: '10pt' },
    '.invoice-print .inv-meta': { fontSize: '9pt', lineHeight: 1.25 },
    '.invoice-print .inv-title': {
      border: 'none !important',
      borderTop: '1px solid #000 !important',
      borderBottom: '1px solid #000 !important',
      borderLeft: '1px solid #000 !important',
      padding: '2pt 0 !important',
      margin: '6pt 0 2pt !important'
    },
    '.invoice-print .inv-title *': { fontSize: '11pt', fontWeight: 700, letterSpacing: '0.5em' },
    '.invoice-print .inv-table th, .invoice-print .inv-table th *': {
      fontFamily: SANS,
      fontSize: '9pt',
      fontWeight: 700,
      letterSpacing: 'normal'
    },
    // Desktop row spacing, so a month of daily deliveries fits on one sheet.
    '.invoice-print .inv-table th, .invoice-print .inv-table td': { padding: '1pt 4pt !important', lineHeight: 1.2 },
    '.invoice-print .inv-table tr': { breakInside: 'avoid' },
    '.invoice-print .inv-total td, .invoice-print .inv-total td *': {
      fontFamily: SANS,
      fontSize: '11pt',
      fontWeight: 700
    },
    '.invoice-print .inv-note': { breakInside: 'avoid', marginTop: '6pt !important' },
    '.invoice-print .inv-note, .invoice-print .inv-note *': { fontSize: '9.5pt' },
    '.invoice-print .inv-note b': { fontFamily: SANS, fontWeight: 700 },
    '.invoice-print .inv-thanks': { fontSize: '10pt', marginTop: '18pt !important' },
    '.invoice-print .inv-deposit': { breakInside: 'avoid', marginTop: '10pt !important' },
    '.invoice-print .inv-refundable': { fontSize: '9.5pt', marginTop: '3pt !important' }
  }
} as const

const PrintPage: React.FC = () => {
  const router = useRouter()
  const { query } = router
  // Query parameters are unavailable during server rendering. Delay parsing
  // until after hydration so the server and first client render match.
  const [isClientReady, setIsClientReady] = useState(false)
  useEffect(() => setIsClientReady(true), [])

  const urlSearch = isClientReady ? window.location.search : ''
  const urlParams = useMemo(() => new URLSearchParams(urlSearch), [urlSearch])

  // Normalize into array of IDs
  const ids: string[] = useMemo(() => {
    if (!isClientReady) return []
    if (typeof query.customerids === 'string') {
      return query.customerids.split(',').filter(Boolean)
    }
    const customerids = urlParams?.get('customerids')
    if (customerids) {
      return customerids.split(',').filter(Boolean)
    }
    if (typeof query.customerid === 'string') {
      return [query.customerid]
    }
    const customerid = urlParams?.get('customerid')
    if (customerid) {
      return [customerid]
    }
    return []
  }, [isClientReady, query.customerids, query.customerid, urlParams])

  const startDate = isClientReady ? (query.startdate as string) || urlParams.get('startdate') || '' : ''
  const endDate = isClientReady ? (query.enddate as string) || urlParams.get('enddate') || '' : ''
  // Bottle deposits typed in on the invoice screen for new customers.
  const deposits = useMemo(
    () => depositsFromParam(isClientReady ? (query.deposits as string) || urlParams.get('deposits') : ''),
    [isClientReady, query.deposits, urlParams]
  )
  // The date to print on the invoices, picked on the invoice screen; today in Pakistan otherwise.
  const invoiceDateText = formatInvoiceDate(
    parseInvoiceDate(isClientReady ? (query.invoicedate as string) || urlParams.get('invoicedate') : '') ||
      businessToday()
  )

  const [data, setData] = useState<Record<string, any[]>>({})
  const [dataLoaded, setDataLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const hasTriggeredOutput = useRef(false)

  // The certification marks load before print/download begins.
  const invoiceCount = Object.values(data).filter(rows => Array.isArray(rows) && rows.length > 0).length
  const totalLogos = invoiceCount * 3
  const [logosLoaded, setLogosLoaded] = useState(0)
  const onLogoLoad = useCallback(() => setLogosLoaded(n => n + 1), [])

  // Fetch invoice data
  useEffect(() => {
    if (!ids.length || !startDate || !endDate) return
    setDataLoaded(false)
    setLoadError(null)
    setLogosLoaded(0)
    hasTriggeredOutput.current = false
    const fetchInvoiceData = async () => {
      const idToken = await firebaseAuth.currentUser?.getIdToken()

      return axios.get('/api/invoice', {
        params: { customerids: ids.join(','), startDate, endDate },
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined
      })
    }

    fetchInvoiceData()
      .then(res => setData(res.data))
      .catch(() => {
        setLoadError('Unable to load the invoice data. Please return to the invoice list and try again.')
      })
      .finally(() => setDataLoaded(true))
  }, [ids, startDate, endDate])

  const action = (query.action as string) || urlParams?.get('action') || ''

  const generateAndDownloadPdf = useCallback(async () => {
    setIsExporting(true)
    setExportError(null)

    // Capture each invoice block and add to a single PDF
    const blocks = Array.from(document.querySelectorAll('.invoice-block')) as HTMLElement[]
    if (!blocks.length) {
      setIsExporting(false)
      setExportError('There are no invoices available to export.')

      return
    }

    try {
      // Wait for local images to finish loading, with a bounded wait so an
      // unavailable image can never leave the download screen hanging.
      await Promise.all(
        Array.from(document.images).map(image => {
          if (image.complete) return Promise.resolve()

          return new Promise<void>(resolve => {
            const timeout = window.setTimeout(resolve, 5000)
            image.addEventListener(
              'load',
              () => {
                window.clearTimeout(timeout)
                resolve()
              },
              { once: true }
            )
            image.addEventListener(
              'error',
              () => {
                window.clearTimeout(timeout)
                resolve()
              },
              { once: true }
            )
          })
        })
      )

      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' })

      for (let i = 0; i < blocks.length; i++) {
        const el = blocks[i]
        const canvas = await html2canvas(el, {
          // 3x keeps logos and text crisp in the downloaded PDF (2x looked soft).
          scale: 3,
          useCORS: true,
          backgroundColor: '#ffffff',
          imageTimeout: 5000,
          logging: false
        })
        const imgData = canvas.toDataURL('image/png')

        const pageWidth = pdf.internal.pageSize.getWidth()
        const pageHeight = pdf.internal.pageSize.getHeight()

        const imgWidth = pageWidth - 20
        const imgHeight = (canvas.height * imgWidth) / canvas.width

        const marginLeft = 10
        const marginTop = 10

        let remainingHeight = imgHeight
        let position = marginTop
        if (i > 0) pdf.addPage()
        while (remainingHeight > 0) {
          pdf.addImage(imgData, 'PNG', marginLeft, position, imgWidth, imgHeight, undefined, 'FAST')
          remainingHeight -= pageHeight - 20
          if (remainingHeight > 0) {
            pdf.addPage()
            position = marginTop - (imgHeight - remainingHeight)
          }
        }
      }

      const fileBase = blocks.length === 1 ? blocks[0].getAttribute('data-account') || 'Invoice' : 'Invoices'
      const fileName = `${fileBase}_${format(new Date(), 'yyyyMMdd_HHmm')}.pdf`
      const blob = pdf.output('blob')
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = fileName
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
    } catch (error) {
      console.error('PDF export failed', error)
      setExportError(
        'The PDF could not be generated. Please retry. If the problem continues, use Print and save as PDF.'
      )
      hasTriggeredOutput.current = false
    } finally {
      setIsExporting(false)
    }
  }, [])

  // Once data and logos are all loaded, either print or download
  useEffect(() => {
    if (!hasTriggeredOutput.current && dataLoaded && invoiceCount > 0 && logosLoaded >= totalLogos) {
      hasTriggeredOutput.current = true
      if (action === 'download') {
        generateAndDownloadPdf()
      } else {
        window.print()
      }
    }
  }, [action, dataLoaded, invoiceCount, logosLoaded, totalLogos, generateAndDownloadPdf])

  const fmt = (d: string) => {
    try {
      return formatDisplayDate(d, '—')
    } catch {
      return '—'
    }
  }
  // Amounts print like the desktop invoice: 1,320.00
  const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const getLineTotal = (row: any) => {
    if (row.orderamount !== null && row.orderamount !== undefined) return Number(row.orderamount)

    return Number(row.orderqty || 0) * Number(row.rate_per_bottle || 0)
  }

  if (!isClientReady || !ids.length || !startDate || !endDate) {
    return <Box sx={{ p: 6 }}>A customer and an invoice date range are required.</Box>
  }

  if (loadError) {
    return <Box sx={{ p: 6 }}>{loadError}</Box>
  }

  if (!dataLoaded) {
    return <Box sx={{ p: 6 }}>Preparing invoice…</Box>
  }

  if (dataLoaded && invoiceCount === 0) {
    return <Box sx={{ p: 6 }}>No invoiceable orders were found for the selected customers and invoice date range.</Box>
  }

  return (
    <>
      <GlobalStyles styles={printStyles} />

      <Box className='invoice-print' sx={{ backgroundColor: '#fff', color: '#000', p: 4 }}>
        {action === 'download' && isExporting ? <Box sx={{ mb: 3 }}>Generating your PDF…</Box> : null}
        {action === 'download' && exportError ? (
          <Box sx={{ mb: 3 }}>
            <Typography color='error' sx={{ mb: 2 }}>
              {exportError}
            </Typography>
            <button type='button' onClick={generateAndDownloadPdf}>
              Retry download
            </button>
          </Box>
        ) : null}
        {ids.map(cid => {
          const rows = Array.isArray(data[cid]) ? data[cid] : []
          if (!rows.length) return null

          // Compute totals
          const totDel = rows.reduce((s, r) => s + (r.orderqty || 0), 0)
          const totRet = rows.reduce((s, r) => s + (r.returnqty || 0), 0)
          const totAmt = rows.reduce((s, r) => s + getLineTotal(r), 0)

          const first = rows[0]
          const invoiceNumbers = (data.__invoiceNumbers as unknown as Record<string, string>) || {}
          const invoiceNumber = invoiceNumbers[cid] || '—'

          return (
            <Box
              key={cid}
              sx={{
                position: 'relative', // for screen-only absolute footer
                mb: 6,
                pb: '2rem' // space for footer on screen
              }}
              className='invoice-block'
              data-account={invoiceNumber}
            >
              <table className='inv-sheet'>
                <thead>
                  <tr>
                    <td>
                      <div className='inv-sheet-top' />
                    </td>
                  </tr>
                </thead>
                <tfoot>
                  <tr>
                    <td>
                      <div className='inv-sheet-bottom' />
                    </td>
                  </tr>
                </tfoot>
                <tbody>
                  <tr>
                    <td>
                      {/* HEADER WITH LOGOS. Invoices are printed on Rivielle letterhead
                  that already carries these marks, so the header is left off
                  paper (the page margin keeps the details below the
                  letterhead). The screen, Download and WhatsApp PDFs keep it. */}
                      <Grid
                        container
                        className='invoice-logos'
                        alignItems='center'
                        sx={{
                          mb: 2,
                          '& img': {
                            display: 'inline-block',
                            objectFit: 'contain',
                            maxHeight: 100,
                            WebkitPrintColorAdjust: 'exact'
                          }
                        }}
                      >
                        <Grid item xs={4} textAlign='left'>
                          <img
                            src='/images/avatars/5.-Manfaat-ISO-22000-Bagi-Bisnis.webp'
                            alt='ISO 22000'
                            width={180}
                            height={80}
                            onLoad={onLogoLoad}
                            onError={onLogoLoad}
                          />
                        </Grid>
                        <Grid item xs={4} textAlign='center'>
                          <img
                            src='/images/avatars/output-onlinepngtools.png'
                            alt='Rivielle - The Premium Drinking Water'
                            width={240}
                            height={105}
                            onLoad={onLogoLoad}
                            onError={onLogoLoad}
                          />
                          <Typography variant='body2' sx={{ color: '#000' }}>
                            Rivielle.org
                          </Typography>
                        </Grid>
                        <Grid item xs={4} textAlign='right'>
                          <img
                            src='/images/avatars/pngwing.com.png'
                            alt='Pakistan Standards'
                            width={180}
                            height={80}
                            onLoad={onLogoLoad}
                            onError={onLogoLoad}
                          />
                        </Grid>
                      </Grid>

                      {/* CUSTOMER INFO */}
                      <Typography className='inv-name' variant='h6' fontWeight={700}>
                        {[first.firstname, first.lastname].filter(Boolean).join(' ') || '—'}
                      </Typography>
                      <Typography className='inv-address' sx={{ whiteSpace: 'pre-line' }}>
                        {first.addressres || '—'}
                      </Typography>

                      {/* Same order as the desktop RMS invoice: date, account, then our invoice number. */}
                      <Typography className='inv-date' sx={{ mt: 2 }}>
                        <b>Date: {invoiceDateText}</b>
                      </Typography>
                      <Typography className='inv-meta' variant='body2'>
                        Account #: {first.accountno}
                      </Typography>
                      <Typography className='inv-meta' variant='body2' sx={{ mb: 2 }}>
                        Invoice #: {invoiceNumber}
                      </Typography>

                      <Box
                        className='inv-title'
                        sx={{ textAlign: 'center', border: '1px solid rgba(0,0,0,0.7)', py: 1, mb: 1 }}
                      >
                        <Typography letterSpacing={4} fontWeight={700}>
                          INVOICE DETAILS
                        </Typography>
                      </Box>

                      {/* DETAILS TABLE */}
                      {/* Compact black rows with plain bold headings, like the desktop invoice. */}
                      <Table
                        className='inv-table'
                        size='small'
                        sx={{
                          '& th, & td': { color: '#000', borderBottom: 'none', py: 0.5 },
                          '& th': {
                            textTransform: 'none',
                            letterSpacing: 0,
                            fontSize: '0.875rem',
                            borderBottom: '2px solid #000'
                          }
                        }}
                      >
                        <TableHead>
                          <TableRow>
                            <MUITableCell>
                              <b>Invoice Date</b>
                            </MUITableCell>
                            <MUITableCell align='right'>
                              <b>Bottles Delivered</b>
                            </MUITableCell>
                            <MUITableCell align='right'>
                              <b>Bottles Returned</b>
                            </MUITableCell>
                            <MUITableCell align='right'>
                              <b>Rate</b>
                            </MUITableCell>
                            <MUITableCell align='right'>
                              <b>Total</b>
                            </MUITableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {rows.map((r, i) => {
                            const amt = getLineTotal(r)
                            return (
                              <TableRow key={i}>
                                <MUITableCell>{fmt(r.InvoiceDate)}</MUITableCell>
                                <MUITableCell align='right'>{r.orderqty}</MUITableCell>
                                <MUITableCell align='right'>{r.returnqty || 0}</MUITableCell>
                                <MUITableCell align='right'>{money(Number(r.rate_per_bottle || 0))}</MUITableCell>
                                <MUITableCell align='right'>{money(amt)}</MUITableCell>
                              </TableRow>
                            )
                          })}
                          <TableRow
                            className='inv-total'
                            sx={{ '& td': { borderTop: '2px solid #000', borderBottom: '2px solid #000' } }}
                          >
                            <MUITableCell>
                              <b>TOTAL</b>
                            </MUITableCell>
                            <MUITableCell align='right'>
                              <b>{totDel}</b>
                            </MUITableCell>
                            <MUITableCell align='right'>
                              <b>{totRet}</b>
                            </MUITableCell>
                            <MUITableCell />
                            <MUITableCell align='right'>
                              <b>{money(totAmt)}</b>
                            </MUITableCell>
                          </TableRow>
                        </TableBody>
                      </Table>

                      {/* NOTE & THANK YOU */}
                      {deposits[cid] ? <InvoiceDepositSection deposit={deposits[cid]} /> : null}

                      <Box className='inv-note' mt={2}>
                        <InvoiceAmountDue water={totAmt} deposit={deposits[cid]} />
                        <Typography className='inv-thanks' sx={{ mt: 3 }}>
                          Thank you.
                        </Typography>
                      </Box>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* INLINE FOOTER */}
              <Box
                className='page-footer'
                sx={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  px: 2,
                  py: 1,
                  backgroundColor: '#DCF0FB',
                  borderTop: '1px solid rgba(0,0,0,0.2)',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: '#000',
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                  textAlign: 'center',
                  '@media print': {
                    position: 'fixed'
                  }
                }}
              >
                Plot # C-3-28 Block-B Korangi Industrial Area, Karachi. Cell: 0300-2734089 - 0332-4422385 Ph:
                021-3515-1000
              </Box>
            </Box>
          )
        })}
      </Box>
    </>
  )
}

export default PrintPage
