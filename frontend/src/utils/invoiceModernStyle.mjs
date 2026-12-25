// Approved A-modern document presentation. Shared by issued previews, financial invoices and trade documents.
// Presentation only: stored fields, amounts, approval and issued snapshots remain owned by each workflow.
export const invoiceModernCss = `
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-unit,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-currency{white-space:nowrap}
.invoice-sheet.invoice-trade .invoice-document-top .invoice-heading{font-size:22px}

.invoice-sheet:is(.invoice-print,.invoice-readonly){font-family:'Segoe UI','Malgun Gothic',Arial,sans-serif;color:#23384c;font-size:12px;line-height:1.55;padding:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) *{overflow-wrap:normal!important;word-break:normal!important;hyphens:none!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-top,.invoice-sheet:is(.invoice-print,.invoice-readonly) .trade-title{padding:0 0 16px;margin:0;border-bottom:2px solid #24445e;align-items:center;min-height:66px;flex-shrink:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-top .invoice-heading,.invoice-sheet:is(.invoice-print,.invoice-readonly) .trade-title .invoice-heading{font-size:28px;letter-spacing:.5px;padding:0;line-height:1.2;white-space:nowrap}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .trade-title .invoice-heading{font-size:23px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-identifiers{width:49%;display:grid;grid-template-columns:1.25fr 1fr;gap:22px;padding:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-identifiers .invoice-cell-value{white-space:nowrap;font-size:12px;font-weight:600}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-parties{margin:24px 0;gap:9px;flex-shrink:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-pair-row{gap:28px;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-title{font-size:10px!important;letter-spacing:1.1px!important;font-weight:700;color:#24445e!important;border-bottom:1px solid #c5d2dc;padding:0 0 8px!important;margin:0 0 2px!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-main .invoice-cell:first-child .invoice-cell-value{font-size:13px!important;line-height:1.45;font-weight:650}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-contacts{display:grid!important;grid-template-columns:1fr!important;gap:2px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-cell-value{font-size:11.5px;line-height:1.55;border:0!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-main .invoice-cell:last-child .invoice-cell-value{font-size:10.5px!important;color:#69798a}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-row{gap:4px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-lines{margin:0 0 22px!important;table-layout:fixed;flex-shrink:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) th{font-size:10px!important;line-height:1.4;white-space:nowrap;text-align:left;padding:10px 6px!important;background:#edf2f6;border-top:1px solid #b9c9d6;border-bottom:1px solid #b9c9d6;color:#304b62;letter-spacing:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) td{font-size:11px!important;line-height:1.6;padding:12px 6px!important;border-bottom:1px solid #e0e7ed;vertical-align:top}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .num,.invoice-sheet:is(.invoice-print,.invoice-readonly) th.num{white-space:nowrap!important;text-align:right!important;font-variant-numeric:tabular-nums}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-summary{margin:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:28px;row-gap:20px;border:0;padding:0;background:white;flex-shrink:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-remark{min-height:0;margin:0;padding:0;grid-column:1/-1}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-remark>.invoice-cell-label,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-summary-title{display:block;font-size:10px!important;line-height:1.4;letter-spacing:1px!important;font-weight:700!important;color:#24445e!important;white-space:nowrap;border-bottom:1px solid #c5d2dc;padding:0 0 8px!important;margin:0 0 10px!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-remark>p+p{margin:0!important;font-size:11px;line-height:1.65}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-section{grid-column:1;grid-row:2;display:block;margin:0;padding:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-summary-details{grid-column:2;grid-row:2;display:block;padding:0;margin:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-grid{display:block}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card{display:grid;grid-template-columns:102px minmax(0,1fr);gap:6px 10px!important;align-content:start;padding:0!important;margin:0;border:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card dt,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card dd,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-amount-row{font-family:inherit!important;font-size:11px!important;line-height:1.65!important;margin:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card dt{color:#69798a;white-space:nowrap}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card dd{color:#23384c}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-amount-row{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-amount-row>span:last-child{white-space:nowrap;text-align:right}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-subtotals{padding:0;margin:0;text-align:left}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-total{margin-top:12px!important;padding:12px 0 0!important;border-top:2px solid #24445e;border-bottom:0;font-size:21px!important;line-height:1.3;display:flex;justify-content:space-between;font-weight:700;white-space:nowrap}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-total span:last-child{color:#24445e}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-signature{margin:36px 0 0;padding-top:0;display:flex;justify-content:flex-end;flex-shrink:0;width:100%;height:50mm;box-sizing:border-box;break-inside:avoid}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-stamp{width:58mm;border:0;padding:0;margin:0;border-radius:0;min-height:0;text-align:center;display:flex;flex-direction:column;justify-content:flex-end;color:#69798a}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-stamp strong{font-size:10px;color:#23384c;line-height:1.4}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-signing-space{height:40mm;flex-shrink:0}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-stamp>p{font-size:9px;white-space:nowrap;border-top:1px solid #8fa3b4;padding-top:6px;line-height:1.4}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .trade-meta{font-size:11px;margin:16px 0;gap:20px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .trade-notes{font-size:11px;margin-top:14px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-parties:not(.invoice-paired-parties){display:grid;grid-template-columns:1fr 1fr;column-gap:28px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party{display:block}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party .invoice-party-row{margin-top:9px}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party .invoice-cell-label{display:none}
.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party .invoice-party-main{display:block}

  .invoice-sheet:is(.invoice-print,.invoice-readonly){font-size:11px}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-top .invoice-heading{font-size:26px}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-identifiers .invoice-cell-value{font-size:11px}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-parties{margin-bottom:38px}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-main .invoice-cell:first-child .invoice-cell-value{font-size:12px!important;font-weight:600}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-cell-value{font-size:10.5px}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) td{font-size:10px!important;padding-top:11px!important;padding-bottom:11px!important}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) th{font-size:9.5px!important}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-summary{row-gap:34px}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-remark>p+p{font-size:10px;line-height:1.65}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card dt,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-bank-card dd,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-amount-row{font-size:10px!important}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-total{font-size:15px!important;font-weight:600;border-top-width:1px;margin-top:10px!important;padding-top:10px!important}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-party-title,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-summary-title,.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-remark>.invoice-cell-label{font-size:9.5px!important;letter-spacing:.8px!important}
  .invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-identifiers{width:auto;grid-template-columns:116px 78px;gap:20px;margin-left:auto;flex-shrink:0}.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-identifiers .invoice-cell:last-child .invoice-cell-value{text-align:right}.invoice-sheet:is(.invoice-print,.invoice-readonly) .invoice-document-identifiers .invoice-cell-value{white-space:nowrap}

/* Keep financial invoices compact without changing trade documents. */
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-parties{margin:22px 0 36px;row-gap:9px}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-party-title{padding-bottom:7px!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-parties .invoice-party-row{align-content:start;row-gap:5px}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-party .invoice-party-row{margin-top:9px}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-parties .invoice-cell .invoice-cell-value{min-height:0;padding:0;line-height:1.5;overflow-wrap:anywhere!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-parties .invoice-party-contacts{display:flex!important;flex-wrap:wrap;align-items:baseline;gap:4px 16px}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-party-contacts .invoice-cell{flex:0 0 auto;max-width:100%}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-party-contacts .invoice-cell:last-child{flex-basis:100%}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-lines{margin-bottom:22px!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-lines td{padding-top:7px!important;padding-bottom:7px!important}
.invoice-sheet:is(.invoice-print,.invoice-readonly):not(.invoice-trade) .invoice-summary{row-gap:22px}
.invoice-sheet.invoice-print:not(.invoice-trade) .invoice-remark{display:grid;grid-template-rows:auto minmax(4lh,auto);align-content:start;padding-bottom:6px;border-bottom:1px solid #b6c7d4;font-size:10px;line-height:1.65}
.invoice-sheet.invoice-print:not(.invoice-trade) .invoice-remark>.invoice-cell-label{padding-bottom:4px!important;margin-bottom:6px!important}

.invoice-sheet.invoice-readonly [data-invoice-form-header="readonly"]{border:0;padding:20px 20px 0}
.invoice-sheet.invoice-readonly .invoice-summary{padding:0 20px 20px}
.invoice-sheet.invoice-readonly .invoice-summary-details{min-height:0;border:0;border-radius:0}
.invoice-sheet.invoice-readonly .invoice-summary-section{grid-column:2;grid-row:2}
.invoice-sheet.invoice-readonly .invoice-summary-section>.MuiStack-root:first-child{border-bottom:1px solid #c5d2dc;padding-bottom:8px;margin-bottom:10px}
.invoice-sheet.invoice-readonly .invoice-summary-section>.MuiStack-root:first-child .MuiTypography-root{font-size:10px;letter-spacing:.8px;color:#24445e;font-weight:700}
.invoice-sheet.invoice-readonly .invoice-summary-section .MuiTypography-root{font-size:11px}
.invoice-sheet.invoice-readonly .invoice-summary-details{grid-row:auto;grid-column:auto}
.invoice-sheet.invoice-readonly .invoice-lines{min-width:760px}
.invoice-sheet.invoice-readonly .invoice-party-title{white-space:normal}
.invoice-sheet.invoice-readonly .invoice-parties .invoice-cell-label{display:none}
.invoice-sheet.invoice-readonly .invoice-party-main{grid-template-columns:1fr}
.invoice-sheet.invoice-readonly .invoice-party-main .invoice-cell:last-child .invoice-cell-label{display:inline}
@media screen and (max-width:600px){
.invoice-sheet.invoice-readonly .invoice-document-top{display:flex;flex-wrap:wrap;gap:16px}
.invoice-sheet.invoice-readonly .invoice-document-identifiers{margin-left:auto;width:auto;grid-template-columns:minmax(116px,1fr) 78px}
.invoice-sheet.invoice-readonly .invoice-parties:not(.invoice-paired-parties){grid-template-columns:1fr}
.invoice-sheet.invoice-readonly .invoice-summary{grid-template-columns:1fr}
.invoice-sheet.invoice-readonly .invoice-summary-section,.invoice-sheet.invoice-readonly .invoice-bank-section{grid-column:1;grid-row:auto}
}

.invoice-sheet.invoice-print .invoice-bank-grid:has(.invoice-bank-card:nth-child(2)) .invoice-bank-card{gap:1px 10px!important;padding-bottom:6px!important}
.invoice-sheet.invoice-print .invoice-bank-grid:has(.invoice-bank-card:nth-child(2)) .invoice-bank-card dt,.invoice-sheet.invoice-print .invoice-bank-grid:has(.invoice-bank-card:nth-child(2)) .invoice-bank-card dd{line-height:1.25!important}
.invoice-sheet.invoice-print .invoice-bank-grid:has(.invoice-bank-card:nth-child(2)) .invoice-bank-card:last-child{padding-bottom:0!important}
.invoice-sheet.invoice-print .invoice-bank-grid[data-bank-address]:has(.invoice-bank-card:nth-child(3)) .invoice-bank-card{grid-template-columns:102px auto max-content minmax(78px,1fr);row-gap:0!important}
.invoice-sheet.invoice-print .invoice-bank-grid[data-bank-address]:has(.invoice-bank-card:nth-child(3)) .invoice-bank-card dd:not(:nth-last-child(-n+4)){grid-column:2/-1}
.invoice-sheet.invoice-print .invoice-bank-grid[data-bank-address]:has(.invoice-bank-card:nth-child(3)) .invoice-bank-card :is(dt,dd){font-size:10px!important;line-height:1.1!important}

.invoice-sheet.invoice-readonly .invoice-document-identifiers .invoice-cell:last-child input{text-align:right}
.invoice-sheet.invoice-readonly [data-invoice-bank-actions]{border-bottom:1px solid #c5d2dc;padding-bottom:8px;margin-bottom:10px}
.invoice-sheet.invoice-readonly [data-invoice-bank-actions]>.MuiTypography-root{font-size:9.5px;letter-spacing:.8px;font-weight:700;color:#24445e}
.invoice-sheet.invoice-trade .invoice-document-top .invoice-heading{font-size:22px}
`;
