import React, { useEffect, useMemo, useState } from 'react'
import Card from '@mui/material/Card'
import Grid from '@mui/material/Grid'
import Button from '@mui/material/Button'
import CardHeader from '@mui/material/CardHeader'
import CardContent from '@mui/material/CardContent'
import TextField from '@mui/material/TextField'
import FormControl from '@mui/material/FormControl'
import InputLabel from '@mui/material/InputLabel'
import Select from '@mui/material/Select'
import MenuItem from '@mui/material/MenuItem'
import FormHelperText from '@mui/material/FormHelperText'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import DatePicker from 'react-datepicker'
import 'react-datepicker/dist/react-datepicker.css'
import * as yup from 'yup'
import toast from 'react-hot-toast'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { useRouter } from 'next/router'
import { vouchertypes } from 'src/constant'
import { fromCalendarDate, toCalendarDateString } from 'src/lib/calendar-date'
import { firebaseAuth } from 'src/services/firebase.service'

type Voucher = {
  voucheramount: number | null
  description: string | null
  vouchertype: number | null
  voucherno: number | null
  id: number
  voucherdate: string | Date | null
}

type VoucherTrans = {
  id: number
  voucherno: number | null
  accountcode: string | null
  chqno: string | null
  debitamount: number | null
  creditamount: number | null
}

type VoucherProps = {
  vouchers: Voucher[]
  vouchertrans: VoucherTrans[]
}

const schema = yup.object().shape({
  description: yup.string().required('Description is required'),
  vouchertype: yup.number().typeError('Voucher type is required').required('Voucher type is required'),
  voucherno: yup.number().typeError('Voucher number is required').required('Voucher number is required'),
  voucheramount: yup.number().typeError('Amount must be a number').required('Amount is required'),
  voucherDate: yup.date().nullable().required('Voucher date is required'),
  lines: yup.array().of(
    yup.object().shape({
      accountcode: yup.string().required('Account code is required'),
      // Optional: cash vouchers have no cheque.
      chqno: yup.string(),
      debitamount: yup.number().typeError('Debit must be a number').required('Debit amount is required'),
      creditamount: yup.number().typeError('Credit must be a number').required('Credit amount is required')
    })
  )
})

const toLines = (vouchertrans: VoucherTrans[]) =>
  vouchertrans.map(t => ({
    lineid: t.id,
    accountcode: t.accountcode ?? '',
    chqno: t.chqno ?? '',
    debitamount: t.debitamount ?? 0,
    creditamount: t.creditamount ?? 0
  }))

const EditVoucherForm = ({ vouchers, vouchertrans }: VoucherProps) => {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [accounts, setAccounts] = useState<{ accountcode: string; accountname: string }[]>([])

  const voucher = vouchers[0] || {
    voucheramount: 0,
    description: '',
    vouchertype: 0,
    voucherno: 0,
    id: 0,
    voucherdate: null
  }

  const {
    control,
    handleSubmit,
    formState: { errors },
    reset
  } = useForm({
    defaultValues: {
      description: voucher.description ?? '',
      vouchertype: voucher.vouchertype ?? 0,
      voucherno: voucher.voucherno ?? 0,
      voucheramount: voucher.voucheramount ?? 0,
      voucherDate: fromCalendarDate(voucher.voucherdate),
      lines: toLines(vouchertrans)
    },
    mode: 'onChange',
    resolver: yupResolver(schema)
  })

  // Every line of the voucher, so a save keeps both sides of the entry.
  const { fields: lineFields } = useFieldArray({ control, name: 'lines' })

  useEffect(() => {
    const loadAccountCodes = async () => {
      try {
        const idToken = await firebaseAuth.currentUser?.getIdToken()
        const res = await fetch('/api/accountnames', {
          headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined
        })
        if (!res.ok) throw new Error('Unable to load account codes')

        const data = await res.json()
        if (Array.isArray(data?.accounts)) {
          setAccounts(data.accounts)
        } else {
          setAccounts([])
        }
      } catch {
        setAccounts([])
      }
    }

    loadAccountCodes()
  }, [])

  useEffect(() => {
    reset({
      description: voucher.description ?? '',
      vouchertype: voucher.vouchertype ?? 0,
      voucherno: voucher.voucherno ?? 0,
      voucheramount: voucher.voucheramount ?? 0,
      voucherDate: fromCalendarDate(voucher.voucherdate),
      lines: toLines(vouchertrans)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voucher.id])

  const typeOptions = useMemo(() => vouchertypes, [])

  const toNumberOrNull = (value: any) => {
    if (value === '' || value === null || value === undefined) return null
    const num = Number(value)
    return Number.isNaN(num) ? null : num
  }

  const onSubmit = async (formData: any) => {
    setLoading(true)
    const payload = {
      voucherid: voucher.id,
      voucherno: voucher.voucherno,
      description: formData.description,
      vouchertype: formData.vouchertype,
      // The picked calendar day, so the date cannot shift back a day.
      voucherdate: toCalendarDateString(formData.voucherDate),
      voucheramount: toNumberOrNull(formData.voucheramount),
      transactions: formData.lines.map((line: any) => ({
        id: line.lineid,
        accountcode: line.accountcode,
        chqno: line.chqno,
        debitamount: toNumberOrNull(line.debitamount),
        creditamount: toNumberOrNull(line.creditamount)
      }))
    }

    try {
      const res = await fetch('/api/voucher-update', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.message || 'Failed to update voucher')
      }

      toast.success('Voucher updated')
      router.push('/app/vouchers')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update voucher')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card>
      <CardHeader title='Edit Voucher' subheader='Update voucher details and transaction.' />
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Grid container spacing={4}>
            <Grid item xs={12}>
              <Typography variant='h6'>Voucher Details</Typography>
              <Divider sx={{ mt: 1, mb: 3 }} />
            </Grid>

            <Grid item xs={12} sm={6}>
              <Controller
                name='voucherno'
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    fullWidth
                    label='Voucher Number'
                    placeholder='Voucher Number'
                    type='number'
                    disabled
                    error={Boolean(errors.voucherno)}
                    helperText={errors.voucherno?.message}
                  />
                )}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <Controller
                name='vouchertype'
                control={control}
                render={({ field }) => (
                  <FormControl fullWidth error={Boolean(errors.vouchertype)}>
                    <InputLabel>Voucher Type</InputLabel>
                    <Select {...field} label='Voucher Type'>
                      {typeOptions.map(t => (
                        <MenuItem key={t.id} value={t.id}>
                          {t.name}
                        </MenuItem>
                      ))}
                    </Select>
                    <FormHelperText>{errors.vouchertype?.message as string}</FormHelperText>
                  </FormControl>
                )}
              />
            </Grid>

            <Grid item xs={12}>
              <Controller
                name='description'
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    fullWidth
                    label='Description'
                    placeholder='Description'
                    multiline
                    minRows={2}
                    error={Boolean(errors.description)}
                    helperText={errors.description?.message}
                  />
                )}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <Controller
                name='voucheramount'
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    fullWidth
                    label='Amount'
                    placeholder='Amount'
                    type='number'
                    inputProps={{ min: 0, step: '0.01' }}
                    error={Boolean(errors.voucheramount)}
                    helperText={errors.voucheramount?.message}
                  />
                )}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <Controller
                name='voucherDate'
                control={control}
                render={({ field }) => (
                  <DatePicker
                    selected={fromCalendarDate(field.value)}
                    onChange={date => field.onChange(date)}
                    placeholderText='Select Voucher Date'
                    dateFormat='yyyy-MM-dd'
                    customInput={
                      <TextField
                        fullWidth
                        label='Voucher Date'
                        error={Boolean(errors.voucherDate)}
                        helperText={errors.voucherDate?.message}
                      />
                    }
                  />
                )}
              />
            </Grid>

            <Grid item xs={12}>
              <Typography variant='h6'>Voucher Transaction</Typography>
              <Divider sx={{ mt: 1, mb: 3 }} />
            </Grid>

            {lineFields.map((line, index) => (
              <React.Fragment key={line.id}>
                <Grid item xs={12} sm={6}>
                  <Controller
                    name={`lines.${index}.accountcode`}
                    control={control}
                    render={({ field }) => (
                      <FormControl fullWidth error={Boolean(errors.lines?.[index]?.accountcode)}>
                        <InputLabel>Account Code</InputLabel>
                        <Select {...field} label='Account Code'>
                          {accounts.map(acc => (
                            <MenuItem key={acc.accountcode} value={acc.accountcode}>
                              {acc.accountcode} – {acc.accountname}
                            </MenuItem>
                          ))}
                        </Select>
                        <FormHelperText>{errors.lines?.[index]?.accountcode?.message as string}</FormHelperText>
                      </FormControl>
                    )}
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Controller
                    name={`lines.${index}.chqno`}
                    control={control}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        fullWidth
                        label='Cheque Number'
                        placeholder='Cheque Number'
                        error={Boolean(errors.lines?.[index]?.chqno)}
                        helperText={errors.lines?.[index]?.chqno?.message}
                      />
                    )}
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Controller
                    name={`lines.${index}.debitamount`}
                    control={control}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        fullWidth
                        label='Debit Amount'
                        placeholder='Debit Amount'
                        type='number'
                        inputProps={{ min: 0, step: '0.01' }}
                        error={Boolean(errors.lines?.[index]?.debitamount)}
                        helperText={errors.lines?.[index]?.debitamount?.message}
                      />
                    )}
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Controller
                    name={`lines.${index}.creditamount`}
                    control={control}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        fullWidth
                        label='Credit Amount'
                        placeholder='Credit Amount'
                        type='number'
                        inputProps={{ min: 0, step: '0.01' }}
                        error={Boolean(errors.lines?.[index]?.creditamount)}
                        helperText={errors.lines?.[index]?.creditamount?.message}
                      />
                    )}
                  />
                </Grid>
              </React.Fragment>
            ))}

            <Grid item xs={12}>
              <Box display='flex' gap={2}>
                <Button type='submit' variant='contained' disabled={loading}>
                  {loading ? 'Saving...' : 'Save Changes'}
                </Button>
                <Button variant='outlined' onClick={() => router.push('/app/vouchers')}>
                  Cancel
                </Button>
              </Box>
            </Grid>
          </Grid>
        </form>
      </CardContent>
    </Card>
  )
}

export default EditVoucherForm
