import { requirementOptions } from 'src/lib/requirements'
import { GetServerSideProps } from 'next/types'
import CustomerForm from '../CustomerForm'
import prisma from 'src/lib/prisma'
import { DeliveryTruck, listTrucks } from 'src/lib/delivery-trucks'

type FormValues = {
  firstname: string
  lastname: string
  datefirstcontacted: string
  customertype: string
  dateofbirth: string
  accountno: string
  telephoneres: string
  telephoneoffice: string
  addressres: string
  email: string
  delieverydate: string
  deliveryarea: string
  paymentmode: string
  notes: string
  addressoffice: string
  depositamount: string
  requirement: string
  truckid: string
  reqbottles: string
  tax: string
}

type CustomerFormPageProps = {
  customerData: FormValues
  customerTypes: { id: number; customertype: string }[]
  pickrequirement: { id: number; requirement: string }[]
  paymentmode: { id: number; paymentmode: string }[]
  deliveryTrucks: DeliveryTruck[]
  deliveryAreas: { id: number; deliveryarea: string }[]
}

const CustomerFormPage = ({
  customerData,
  customerTypes,
  pickrequirement,
  paymentmode,
  deliveryTrucks,
  deliveryAreas
}: CustomerFormPageProps) => {

  return (
    <div>
      <CustomerForm
      // @ts-ignore
        customerData={customerData}
        customerTypes={customerTypes}
        pickrequirement={pickrequirement}
        paymentmode={paymentmode}
        deliveryTrucks={deliveryTrucks}
        deliveryAreas={deliveryAreas}
      />
    </div>
  )
}

// @ts-ignore
export const getServerSideProps: GetServerSideProps<CustomerFormPageProps> = async () => {
  try {
    const customerData = {
      firstname: '',
      lastname: '',
      datefirstcontacted: '',
      customertype: '',
      dateofbirth: '',
      accountno: '',
      telephoneres: '',
      telephoneoffice: '',
      addressres: '',
      email: '',
      delieverydate: '',
      deliveryarea: '',
      paymentmode: '',
      notes: '',
      addressoffice: '',
      depositamount: '',
      requirement: '',
      truckid: '',
      reqbottles: '',
      tax: ''
    }

    const [
      customerTypes,
      pickrequirement,
      deliveryTrucks,
      paymentmode,
      deliveryAreas
    ] = await Promise.all([
      prisma.pick_customertype.findMany()
        .catch(err => {
          console.error('Error loading customer types:', err)
          return []
        }),
      prisma.pick_requirement.findMany()
        .catch(err => {
          console.error('Error loading requirements:', err)
          return []
        }),
      listTrucks()
        .catch(err => {
          console.error('Error loading delivery trucks:', err)
          return []
        }),
      // Coupons are no longer sold (client, 11 Nov 2026), so Coupon is not offered.
      prisma.pick_paymentmode.findMany({ where: { NOT: { paymentmode: 'Coupon' } } })
        .catch(err => {
          console.error('Error loading payment modes:', err)
          return []
        }),
      prisma.pick_deliveryarea.findMany()
        .catch(err => { console.error('Error loading delivery areas:', err); return [] })
    ])


    return {
      props: {
        customerData,
        customerTypes,
        pickrequirement: requirementOptions(pickrequirement),
        paymentmode,
        deliveryTrucks,
        deliveryAreas
      }
    }
  } catch (error) {
    console.error(error)

    return {
      notFound: true
    }
  }
}

export default CustomerFormPage
