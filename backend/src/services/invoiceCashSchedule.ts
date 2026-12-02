// Current planning dates are separate from the immutable issued document.
export const invoiceCollectionDate=(invoice:any):string|null=>invoice.cashScheduleEvents?.[0]?.scheduledDate||invoice.snapshot?.fields?.expectedCollectionDate||null;
