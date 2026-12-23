import React from 'react';
import {Box,Stack,Typography} from '@mui/material';
import {shippingDocumentReviewText} from '../constants/shippingDocumentReview';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function ShippingDocumentReview({rows,bills,languageCode}){
 const t={...(shippingDocumentReviewText[languageCode]||shippingDocumentReviewText.en),houseBill:'HBL'},documentLabel=(shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en).document;
 if(!bills.length)return null;
 return <Stack spacing={.5} data-document-reviews>{bills.map(bill=>{
  const row=rows.find(item=>item.billId===bill.id),findings=row?.result?.findings||[];
  const status=!row?t.none:row.stale?t.stale:row.status==='READY'?(row.result?.checkedCount===0?t.insufficient:findings.length?t.issues+' '+findings.length:t.READY+' · '+t.clear):t[row.status];
  return <Box key={bill.id} data-bill-review={bill.id}>{findings.length?<Box component="details"><Typography component="summary" variant="caption" sx={{cursor:'pointer',color:row.stale?'text.secondary':'warning.main'}}>{bill.number} · {status}</Typography><Stack spacing={1} sx={{mt:1}}>{findings.map((finding,index)=><Box key={index} sx={{p:1,bgcolor:'action.hover',borderRadius:1,overflowWrap:'anywhere'}}><Typography variant="caption" fontWeight={600}>{t[finding.field]||finding.field}</Typography><Typography variant="body2">{finding.messages?.[languageCode]||finding.messages?.en}</Typography><Typography variant="caption" component="div" sx={{whiteSpace:'pre-wrap'}}>{finding.source==='FILE'?t.file:finding.source==='DOCUMENT'?documentLabel:t.transport}: {finding.expected||'—'}</Typography><Typography variant="caption" component="div" sx={{whiteSpace:'pre-wrap'}}>{t.actual}: {finding.actual||'—'}</Typography></Box>)}</Stack></Box>:<Typography variant="caption" color="text.secondary">{bill.number} · {status}</Typography>}</Box>;
 })}</Stack>;
}
