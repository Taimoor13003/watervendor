import React, { useState, ChangeEvent } from 'react';
import Card from '@mui/material/Card';
import CardHeader from '@mui/material/CardHeader';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import { DataGrid, GridColDef, GridRenderCellParams } from '@mui/x-data-grid';
import { formatDisplayDate } from 'src/lib/display-date'
import DatePickerWrapper from 'src/@core/styles/libs/react-datepicker';

interface GeneralJournalReportProps {
  data: {
    voucherno: string;
    voucherdate: string;
    accountcode: string;
    debitamount: number;
    creditamount: number;
  }[];
}

const GeneralJournalReport: React.FC<GeneralJournalReportProps> = ({ data }) => {
  const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: 10 });
  const [searchText, setSearchText] = useState<string>('');
  const [filteredData, setFilteredData] = useState(data);

  const filterFields = ['voucherno', 'accountcode'];

  const escapeRegExp = (value: string) => value.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

  const handleSearch = (searchValue: string) => {
    setSearchText(searchValue);
    const searchRegex = new RegExp(escapeRegExp(searchValue), 'i');
    const filteredRows = data.filter(row => {
      return Object.keys(row).some(field => {
        if (filterFields.includes(field)) {

          //@ts-ignore
          return searchRegex.test(row[field]);
        }
        return false;
      });
    });
    setFilteredData(searchValue.length ? filteredRows : data);
  };

  // One line per account in the voucher; every column lists the lines in the
  // same order, so a line's code, name, debit and credit sit side by side.
  const lines = (row: any) => (row.transactions || []).filter((t: any) => t && (t.accountcode || t.debitamount || t.creditamount))
  const lineList = (row: any, value: (t: any) => React.ReactNode) => (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {lines(row).map((t: any, index: number) => (
        <li key={index} style={{ lineHeight: '1.6rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {value(t)}
        </li>
      ))}
    </ul>
  )

  const columns: GridColDef[] = [
    {
      flex: 0.12,
      minWidth: 110,
      field: 'voucherno',
      headerName: 'Voucher #',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant="body2" sx={{ color: 'text.primary', fontWeight: 600 }}>
          {params.row.voucherno}
        </Typography>
      ),
    },
    {
      flex: 0.13,
      minWidth: 120,
      field: 'voucherdate',
      headerName: 'Voucher Date',
      renderCell: (params: GridRenderCellParams) => (
        <Typography variant="body2" sx={{ color: 'text.primary' }}>
          {formatDisplayDate(params.row.voucherdate)}
        </Typography>
      ),
    },
    {
      flex: 0.13,
      minWidth: 120,
      field: 'accountcode',
      headerName: 'Account Code',
      sortable: false,
      renderCell: (params: GridRenderCellParams) => lineList(params.row, t => t.accountcode || '-'),
    },
    {
      flex: 0.3,
      minWidth: 200,
      field: 'accountname',
      headerName: 'Account Name',
      sortable: false,
      renderCell: (params: GridRenderCellParams) => lineList(params.row, t => t.accountname || '-'),
    },
    {
      flex: 0.16,
      minWidth: 120,
      field: 'debitamount',
      headerName: 'Debit Amount',
      sortable: false,
      align: 'right',
      headerAlign: 'right',
      renderCell: (params: GridRenderCellParams) => lineList(params.row, t => Number(t.debitamount || 0).toLocaleString('en-US')),
    },
    {
      flex: 0.16,
      minWidth: 120,
      field: 'creditamount',
      headerName: 'Credit Amount',
      sortable: false,
      align: 'right',
      headerAlign: 'right',
      renderCell: (params: GridRenderCellParams) => lineList(params.row, t => Number(t.creditamount || 0).toLocaleString('en-US')),
    },
  ];

  return (
    <Card>
      <DatePickerWrapper>
        <CardHeader title="General Journal Report" />
        <Grid container paddingX={5} display="flex" justifyContent="space-between">
          <Box>General Journal Report Summary</Box>
        </Grid>

        <DataGrid
          autoHeight
          columns={columns}
          pageSizeOptions={[7, 10, 25, 50]}
          paginationModel={paginationModel}
          onPaginationModelChange={setPaginationModel}
          rows={data}
          getRowId={(row) => row.voucherno}
          getRowHeight={() => 'auto'}
          sx={{
            '& .MuiDataGrid-cell': { py: 1.5, alignItems: 'flex-start' },
            '& .MuiSvgIcon-root': {
              fontSize: '1.125rem',
            },
          }}
          slotProps={{
            baseButton: {
              size: 'medium',
              variant: 'outlined',
            },
            toolbar: {
              value: searchText,
              clearSearch: () => handleSearch(''),
              onChange: (event: ChangeEvent<HTMLInputElement>) => handleSearch(event.target.value),
            },
          }}
        />
      </DatePickerWrapper>
    </Card>
  );
};

export default GeneralJournalReport;
