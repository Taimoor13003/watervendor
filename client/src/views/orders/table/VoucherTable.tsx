import React, { useEffect, useState } from 'react';
import Card from '@mui/material/Card';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Alert from '@mui/material/Alert';
import Icon from 'src/@core/components/icon';
import { DataGrid, GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { useRouter } from 'next/router';
import DatePickerWrapper from 'src/@core/styles/libs/react-datepicker';
import DialougeComponent from './DialougeComponent';
import CustomTextField from 'src/@core/components/mui/text-field';
import DatePicker from 'react-datepicker';
import { fromCalendarDate, toCalendarDateString } from 'src/lib/calendar-date';
import { DISPLAY_DATE_FORMAT, formatDisplayDate } from 'src/lib/display-date';
import axios from 'axios';
import toast from 'react-hot-toast';
import { authHeaders } from 'src/lib/api-client';
import { apiErrorMessage } from 'src/lib/api-error';

const VOUCHER_TYPES = [
  { value: '', label: 'All types' },
  { value: '1', label: 'Payment Voucher' },
  { value: '2', label: 'Received Voucher' },
  { value: '0', label: 'Journal Voucher' },
];

const NO_FILTERS = { type: '', from: null as Date | null, to: null as Date | null, searchText: '' };

const VoucherTable = () => {
  const [rows, setRows] = useState([]);
  const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: 10 });
  const [filters, setFilters] = useState(NO_FILTERS);
  const [open, setOpen] = useState<boolean>(false);
  const [voucherToDelete, setVoucherToDelete] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [total, setTotal] = useState<number>(0);
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const { type, searchText } = filters;
  const from = toCalendarDateString(filters.from) ?? '';
  const to = toCalendarDateString(filters.to) ?? '';
  const datesReversed = Boolean(from && to && from > to);

  // Every filter is applied by the server, so it looks through all vouchers and
  // not only the ones on the page. Any change goes back to the first page.
  const changeFilters = (change: Partial<typeof NO_FILTERS>) => {
    setFilters(current => ({ ...current, ...change }));
    setPaginationModel(current => ({ ...current, page: 0 }));
  };

  useEffect(() => {
    if (datesReversed) return;
    let active = true;
    setIsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const { data: { data, count } } = await axios.get('/api/vouchers', {
          params: { page: paginationModel.page + 1, limit: paginationModel.pageSize, searchText, type, from, to },
        });
        if (!active) return;
        setRows(data);
        setTotal(count);
        setLoadError(false);
      } catch (error) {
        if (active) setLoadError(true);
      } finally {
        if (active) setIsLoading(false);
      }
    }, 500);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [paginationModel.page, paginationModel.pageSize, searchText, type, from, to, datesReversed, reloadKey]);

  // The Delete button only showed a placeholder alert and deleted nothing.
  const handleConfirmDelete = async () => {
    if (!voucherToDelete || deleting) return;
    setDeleting(true);
    try {
      await axios.delete('/api/vouchers', { params: { id: voucherToDelete }, headers: await authHeaders() });
      toast.success('Voucher deleted');
      setOpen(false);
      setVoucherToDelete(null);
      setReloadKey(key => key + 1);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Failed to delete voucher'));
    } finally {
      setDeleting(false);
    }
  };

  const columns: GridColDef[] = [
    {
      flex: 0.25,
      minWidth: 180,
      field: 'voucherno',
      headerName: 'Voucher No',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2' sx={{ color: 'text.primary' }}>
          {params.row.voucherno}
        </Typography>
      ),
    },
    {
      flex: 0.25,
      minWidth: 180,
      field: 'vouchertype',
      headerName: 'Voucher Type',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2' sx={{ color: 'text.primary' }}>
          {params.row.vouchertype}
        </Typography>
      ),
    },
    {
      flex: 0.175,
      type: 'date',
      minWidth: 120,
      headerName: 'Voucher Date',
      field: 'voucherdate',
      valueGetter: (params) => fromCalendarDate(params.row.voucherdate),
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2' sx={{ color: 'text.primary' }}>
          {formatDisplayDate(params.row.voucherdate)}
        </Typography>
      ),
    },
    {
      flex: 0.25,
      minWidth: 180,
      field: 'voucheramount',
      headerName: 'Voucher Amount',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant='body2' sx={{ color: 'text.primary' }}>
          {params.row.voucheramount}
        </Typography>
      ),
    },
    {
      flex: 0.25,
      minWidth: 200,
      field: 'actions',
      headerName: 'Actions',
      renderCell: (params: GridRenderCellParams) => (
        <Box display="flex" gap={2}>
          <Button variant='contained' onClick={() => router.push(`/app/vouchers/edit?voucherid=${params.row.id}`)}>
            Edit
          </Button>
          <Button
            variant='contained'
            onClick={() => {
              setVoucherToDelete(params.row.id);
              setOpen(true);
            }}
          >
            Delete
          </Button>
        </Box>
      ),
    },
  ];

  return (
    <Card>
      <DatePickerWrapper>
        <Box
          sx={{
            px: 5,
            py: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2,
            borderBottom: '1px solid',
            borderColor: 'divider',
            background: theme =>
              theme.palette.mode === 'light'
                ? 'linear-gradient(90deg, rgba(240,248,255,0.65), rgba(225,245,254,0.9))'
                : 'rgba(255,255,255,0.03)'
          }}
        >
          <Box>
            <Typography variant='h5' sx={{ fontWeight: 700 }}>
              Vouchers
            </Typography>
            <Typography variant='body2' color='text.secondary'>
              Search, filter, and manage vouchers.
            </Typography>
          </Box>
          <Box display='flex' gap={2} flexWrap='wrap'>
            <Button variant='outlined' startIcon={<Icon icon='mdi:filter-variant' />} onClick={() => changeFilters(NO_FILTERS)}>
              Reset filters
            </Button>
            <Button
              variant='contained'
              startIcon={<Icon icon='mdi:plus' />}
              onClick={() => router.push('/app/vouchers/create')}
            >
              Create voucher
            </Button>
          </Box>
        </Box>

        <Grid container spacing={4} alignItems='flex-start' sx={{ px: 5, py: 4 }}>
          <Grid item xs={12} sm={6} md={3}>
            <CustomTextField
              select
              fullWidth
              id='voucher-type-filter'
              label='Voucher Type'
              value={type}
              onChange={event => changeFilters({ type: event.target.value })}
              SelectProps={{ displayEmpty: true }}
            >
              {VOUCHER_TYPES.map(option => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </CustomTextField>
          </Grid>
          <Grid item xs={6} sm={3} md={2}>
            <DatePicker
              id='voucher-from-filter'
              selected={filters.from}
              onChange={(date: Date | null) => changeFilters({ from: date })}
              dateFormat={DISPLAY_DATE_FORMAT}
              placeholderText='Any date'
              autoComplete='off'
              showMonthDropdown
              showYearDropdown
              dropdownMode='select'
              customInput={<CustomTextField fullWidth label='From Date' />}
            />
          </Grid>
          <Grid item xs={6} sm={3} md={2}>
            <DatePicker
              id='voucher-to-filter'
              selected={filters.to}
              onChange={(date: Date | null) => changeFilters({ to: date })}
              dateFormat={DISPLAY_DATE_FORMAT}
              placeholderText='Any date'
              autoComplete='off'
              showMonthDropdown
              showYearDropdown
              dropdownMode='select'
              customInput={
                <CustomTextField
                  fullWidth
                  label='To Date'
                  error={datesReversed}
                  helperText={datesReversed ? 'Must be on or after From Date' : undefined}
                />
              }
            />
          </Grid>
          <Grid item xs={12} md={5}>
            <CustomTextField
              fullWidth
              id='voucher-search'
              label='Search'
              placeholder='Voucher no, amount, date or description'
              autoComplete='off'
              value={searchText}
              onChange={event => changeFilters({ searchText: event.target.value })}
              InputProps={{
                endAdornment: searchText ? (
                  <IconButton size='small' aria-label='Clear search' onClick={() => changeFilters({ searchText: '' })}>
                    <Icon fontSize='1.25rem' icon='tabler:x' />
                  </IconButton>
                ) : null,
              }}
            />
          </Grid>
        </Grid>
        {loadError ? (
          <Alert severity='error' sx={{ mx: 5, mb: 4 }}>
            Could not load the vouchers. Please refresh the page.
          </Alert>
        ) : null}

        <DataGrid
          disableColumnFilter
          localeText={{ noRowsLabel: 'No voucher matches' }}
          autoHeight
          columns={columns}
          pageSizeOptions={[7, 10, 25, 50]}
          paginationModel={paginationModel}
          onPaginationModelChange={setPaginationModel}
          paginationMode="server"
          rows={rows}
          getRowId={(row) => row.id}
          rowCount={total}
          loading={isLoading}
          sx={{
            '& .MuiSvgIcon-root': {
              fontSize: '1.125rem',
            },
          }}
        />
      </DatePickerWrapper>

      <DialougeComponent open={open} setOpen={setOpen} onDelete={handleConfirmDelete} />
    </Card>
  );
};

export default VoucherTable;
