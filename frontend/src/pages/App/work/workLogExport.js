import dayjs from 'dayjs';

export const resolveWorkLogExportRange = (dateFrom, dateTo) => ({
  dateFrom: dayjs(dateFrom).startOf('month').format('YYYY-MM-DD'),
  dateTo: dayjs(dateTo).endOf('month').format('YYYY-MM-DD'),
});

export const loadMonthlyWorkLogDetails = async (loadWorkLogs, options) => {
  const groups = await Promise.all(['EMPLOYEE', 'OUTSOURCING'].map(recordKind => loadWorkLogs({
    ...options, recordKind, includeRecords: true, skipCache: true, forceRefresh: true,
  })));
  return groups.flat();
};

export const buildWorkLogExportWorkbook = async (logs, languageCode = 'en') => {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const header = ['Work Type', 'Start Date', 'End Date', 'Factory', 'Worker / Vendor', 'Client', 'Order#', 'Style Code', 'Style', 'Process Code', 'Process', 'CT (sec/pcs) / Outsourcing Unit Price (VND/pcs)', 'Quantity', 'Total CT (sec)', 'Outsourcing Amount (VND)', 'Note'];
  const types = { ko: ['자체', '외주'], en: ['In-house', 'Outsourced'], vi: ['Nội bộ', 'Gia công'] }[languageCode] || ['In-house', 'Outsourced'];
  const months = new Map();
  for (const log of logs) {
    const start = log.coverageStartDate || log.workDate || '';
    const end = log.coverageEndDate || log.workDate || '';
    if (!Array.isArray(log.records)) throw new Error('WORK_LOG_DETAILS_MISSING');
    const month = String(start).slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    const details = months.get(month);
    for (const record of log.records) {
      const outsourced = log.recordKind === 'OUTSOURCING' || record.isOutsourced === true;
      const unit = Number(outsourced ? record.outsourceUnitPrice ?? 0 : record.ctSeconds ?? 0);
      const quantity = Number(record.quantity ?? 0);
      details.push({ outsourced, date: record.effectiveCoverageStartDate || start, values: [
        types[outsourced ? 1 : 0], record.effectiveCoverageStartDate || start, record.effectiveCoverageEndDate || end,
        log.factoryName || '', outsourced ? record.outsourceVendorName || record.workerName || '' : record.workerName || '', record.customerName || '', record.orderNo || '',
        record.styleCode || '', record.styleName || '', record.processCode || '', record.processName || '',
        unit, quantity, outsourced ? null : unit * quantity, outsourced ? unit * quantity : null, record.note || log.note || '',
      ] });
    }
  }
  if (!months.size) months.set('Work Records', []);
  const rule = { style: 'thin', color: { argb: 'FFB8C5D2' } };
  for (const [month, details] of [...months].sort(([a], [b]) => a.localeCompare(b))) {
    const sheet = workbook.addWorksheet(month, { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
    sheet.addRow(header);
    details.sort((a, b) => Number(a.outsourced) - Number(b.outsourced) || String(a.date).localeCompare(String(b.date)));
    details.forEach(row => sheet.addRow(row.values));
    sheet.columns.forEach((column, index) => { column.width = index === 11 ? 30 : index === 15 ? 40 : 22; });
    sheet.eachRow(row => row.eachCell({ includeEmpty: true }, cell => {
      cell.border = { top: rule, bottom: rule, left: rule, right: rule };
      cell.alignment = { vertical: 'middle', wrapText: true };
    }));
    sheet.getRow(1).font = { bold: true, color: { argb: 'FF24445E' } };
    sheet.getRow(1).height = 42;
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF0F6' } };
    for (const column of [12, 13, 14, 15]) sheet.getColumn(column).numFmt = '#,##0.####';
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: header.length } };
  }
  return workbook;
};

export const downloadWorkLogs = async (logs, dateFrom, dateTo, languageCode = 'en', isCurrent = () => true) => {
  const from = dateFrom.slice(0, 7);
  const to = dateTo.slice(0, 7);
  const workbook = await buildWorkLogExportWorkbook(logs, languageCode);
  const blob = new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  if (!isCurrent()) return;
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  try {
    link.href = url; link.download = `work-records-${from}${from === to ? '' : `-${to}`}.xlsx`;
    document.body.appendChild(link); link.click();
  } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
};
