// Compare decimal input exactly without rounding through a JS number.
export function invoiceDecimal(value) {
  const text = String(value ?? '').trim();
  const match = /^([+-]?)(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) return text;
  const whole = match[2].replace(/^0+(?=\d)/, '');
  const fraction = (match[3] || '').replace(/0+$/, '');
  const sign = match[1] === '-' && (whole !== '0' || fraction) ? '-' : '';
  return sign + whole + (fraction ? '.' + fraction : '');
}

// Capture editor values after restoration. Reasons derived from notes and
// display-only source data must not keep a reverted edit dirty.
export function invoiceEditKey({fields, lines, currency, basis, percentages, settlements, billingComplete}) {
  const decimal = invoiceDecimal;
  return JSON.stringify({
    fields: {...fields, notes: fields?.notes ?? '', vatRate: decimal(fields?.vatRate)},
    currency, basis, billingComplete,
    lines: lines.map(row => ({
      key: row.key, quantity: decimal(row.quantity),
      price: decimal(row.unitPriceOverride ?? row.unitPrice), vatRate: decimal(row.vatRate),
      currency: row.currencyCode, code: row.transactionCodeId, description: row.description,
      unit: row.unit, unitId: row.unitId, material: row.materialItemId, variant: row.materialVariantId,
      remark: row.remark, origin: row.origin, hsCode: row.hsCode
    })),
    percentages: Object.entries(percentages || {}).map(([id, value]) => [id, decimal(value)]),
    settlements: Object.entries(settlements || {}).map(([id, row]) =>
      [id, decimal(row.adjustment || '0'), decimal(row.deduction)])
  });
}
