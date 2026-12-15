export function restoreInvoiceDraftLines(content, source) {
  if(content.fields?.billingMode==='FINAL_SHIPMENT'&&content.orders.some(order=>order.shippingRevision!==source.orders.find(row=>row.orderId===order.orderId)?.shipping?.revision))throw new Error('INVOICE_SHIPPING_CHANGED');
  if (![1, 2].includes(content?.version) || content.buyerOrgId !== source.buyerOrgId ||
    content.orders.length !== source.orders.length ||
    content.orders.some(row => !source.orders.some(current => current.orderId === row.orderId &&
      new Date(current.sourceUpdatedAt).getTime() === new Date(row.sourceUpdatedAt).getTime())) ||
    content.lines.length !== source.lines.length) throw new Error('INVOICE_SOURCE_CHANGED');
  const edits = new Map(content.lines.map(row => [row.key, row]));
  if (edits.size !== source.lines.length || source.lines.some(row => !edits.has(row.key))) throw new Error('INVOICE_SOURCE_CHANGED');
  return source.lines.map(row => {
    const edit = edits.get(row.key);
    // Identity, quantities ordered, production and price sources come from the server.
    return { ...row, quantity: edit.quantity, remark: edit.remark, adjustmentReason: edit.adjustmentReason,
      ...(edit.unitPriceOverride !== undefined ? { unitPriceOverride: edit.unitPriceOverride } : {}),
      hsCode: edit.hsCode, origin: edit.origin };
  });
}
