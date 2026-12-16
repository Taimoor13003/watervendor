
import React, { useEffect, useState } from 'react';
import { Customer } from 'src/types/customer';
import { forgetCustomer, lastCustomerList, loadCustomerList } from 'src/lib/customer-list';
import CustomerTable from 'src/views/orders/table/CustomerTable';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

// A–Z by customer name, the way the client looks people up.
const fullName = (c: Customer) =>
  [c.firstname, c.middlename, c.lastname].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
const sortByName = (list: Customer[]) =>
  [...list].sort((a, b) => fullName(a).localeCompare(fullName(b), undefined, { sensitivity: 'base', numeric: true }));

function Index() {
  const [customers, setCustomers] = useState<Customer[]>(() => sortByName(lastCustomerList() ?? []));
  const [loading, setLoading] = useState<boolean>(() => !lastCustomerList());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    loadCustomerList()
      .then(list => {
        if (active) setCustomers(sortByName(list));
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Failed to load customers');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <Box>
      {error ? (
        <Box mb={3} display="flex" flexDirection="column" gap={1}>
          <Typography color="error">{error}</Typography>
          <Typography variant="body2" color="text.secondary">
            Please refresh the page to try again.
          </Typography>
        </Box>
      ) : null}

      <CustomerTable
        data={customers}
        loading={loading}
        onDeleteSuccess={id => {
          forgetCustomer(id);
          setCustomers(prev => prev.filter(c => c.id !== id));
        }}
      />
    </Box>
  );
}

export default Index;
