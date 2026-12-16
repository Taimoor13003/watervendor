import { authFetch } from 'src/lib/api-client'

// Customers and Create Order both need the whole customer list. The last one
// loaded is kept while the app stays open, so the screen can show it at once and
// swap in the fresh list when it arrives. It is gone after a page refresh.
let lastList: any[] | null = null

export const lastCustomerList = () => lastList

/** Always asks the server; never answers from memory. */
export const loadCustomerList = async (): Promise<any[]> => {
  const response = await authFetch('/api/allcustomers')
  if (!response.ok) throw new Error('Failed to load customers')
  const { customers } = await response.json()
  lastList = customers || []

  return lastList as any[]
}

export const forgetCustomer = (id: number) => {
  lastList = lastList?.filter(customer => customer.id !== id) ?? null
}

export const forgetCustomerList = () => {
  lastList = null
}
