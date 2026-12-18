// isForwarder comes from the current company's registered logistics industries.
export const shippingCustomerRole=(customer,currentRole)=>customer?.isForwarder?'forwarder':['shipper','consignee'].includes(currentRole)?currentRole:'shipper';
