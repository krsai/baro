import {compactMeasureHeading} from './CompactHeading';
import React from 'react';
import {TableHead,TableRow,TableCell} from '@mui/material';
import {DocumentEntryTable} from './DocumentEntryCard';
import {accountingCompactText} from '../constants/accountingCompact';
import {getRowActionsLabel} from '../constants/rowActions';

// The same columns and widths for the editable document and its saved source.
export default React.forwardRef(function ExpenseEntryTable({labels,languageCode,children,payeeLabel,...props},ref){
 const t=accountingCompactText[languageCode]||accountingCompactText.en;
 const paymentWidth=languageCode==='ko'?132:212;
 return <DocumentEntryTable {...props} ref={ref} sx={{minWidth:1804}}>
  <colgroup>{[56,128,400-paymentWidth,...(payeeLabel?[216]:[]),104,84,196,152,88,136,128,144,paymentWidth,88,100].map((width,index)=><col key={index} style={{width}}/>)}</colgroup>
  <TableHead><TableRow>{['#',labels.code,labels.description,...(payeeLabel?[payeeLabel]:[]),labels.currency,compactMeasureHeading(labels.quantity),compactMeasureHeading(labels.unit),labels.price,labels.vat,labels.subtotal,labels.tax,labels.total,t.payment,t.itemDetails,getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index} align={[4,6,7,8,9,10].map(value=>value+(payeeLabel?1:0)).includes(index)?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>
  {children}
 </DocumentEntryTable>;
});
