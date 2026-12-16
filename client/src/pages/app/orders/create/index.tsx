import React, { useEffect, useState } from 'react';
import Formvalidation2 from 'src/views/forms/form-validation/Formvalidation2';
import { lastCustomerList, loadCustomerList } from 'src/lib/customer-list'

const CreateOrder = () => {
  const [customers, setCustomers] = useState<any[]>(() => lastCustomerList() ?? []);
  const [loading, setLoading] = useState(() => !lastCustomerList());

  useEffect(() => {
    let active = true

    loadCustomerList()
      .then(list => {
        if (active) setCustomers(list);
      })
      .catch(err => console.error('Error fetching customers:', err))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false
    }
  }, []);

  return (
    // @ts-ignore
    <Formvalidation2 customers={customers} loadingCustomers={loading} />
  );
};

export default CreateOrder;
