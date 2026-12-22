export const isEmployeeWorkLogImport = (payload: any) =>
  (payload?.recordKind === undefined || payload.recordKind === 'EMPLOYEE') &&
  (!Array.isArray(payload?.rows) || payload.rows.every((row: any) =>
    (row?.recordKind === undefined || row.recordKind === 'EMPLOYEE') && (row?.isOutsourced === undefined || row.isOutsourced === false) &&
    row?.outsourcingPartnerId == null && row?.outsourceVendorName == null && row?.outsourceUnitPrice == null));
