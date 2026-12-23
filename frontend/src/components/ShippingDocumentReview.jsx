import React from 'react';
import {Box,Stack,Typography,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import {shippingDocumentReviewText} from '../constants/shippingDocumentReview';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function ShippingDocumentReview({rows,bills,languageCode}){
 const t={...(shippingDocumentReviewText[languageCode]||shippingDocumentReviewText.en),houseBill:'HBL'},documentLabel=(shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en).document;
 if(!bills.length)return null;
 return <Stack spacing={.5} data-document-reviews>{bills.map(bill=>{
  const row=rows.find(item=>item.billId===bill.id),findings=row?.status==='READY'||row?.stale?row?.result?.findings||[]:[];
  const status=!row?t.none:row.stale?t.stale:row.status==='READY'?(row.result?.checkedCount===0?t.insufficient:findings.length?t.issues+' '+findings.length:t.READY+' · '+t.clear):t[row.status];
  return <Box key={bill.id} data-bill-review={bill.id}><Typography variant="caption" sx={{color:row?.stale?'text.secondary':findings.length?'warning.main':'text.secondary'}}>{bill.number} · {status}</Typography>{findings.length>0&&<TableContainer sx={{mt:1}}><Table size="small" aria-label={bill.number+' · '+t.issues} sx={{tableLayout:'fixed','& td,& th':{verticalAlign:'top',whiteSpace:'pre-wrap',overflowWrap:'anywhere',px:1}}}><TableHead><TableRow><TableCell>{t.field}</TableCell><TableCell>{t.reference}</TableCell><TableCell>{t.actual}</TableCell></TableRow></TableHead><TableBody>{findings.map((finding,index)=><React.Fragment key={index}><TableRow data-review-finding={finding.field}><TableCell component="th" scope="row">{t[finding.field]||finding.field}<Typography variant="caption" display="block" color="text.secondary">{finding.source==='FILE'?t.file:finding.source==='DOCUMENT'?documentLabel:finding.source==='HOUSES'?t.houses:t.transport}</Typography></TableCell><TableCell>{finding.expected||'—'}{finding.documents?.length>0&&<Typography variant="caption" display="block" color="text.secondary">{finding.documents.join(', ')}</Typography>}</TableCell><TableCell sx={{color:row.stale?'text.secondary':finding.severity==='WARNING'?'error.main':'warning.main'}}>{finding.actual||'—'}</TableCell></TableRow><TableRow><TableCell colSpan={3} sx={{pt:0}}><Typography variant="caption">{finding.messages?.[languageCode]||finding.messages?.en}</Typography></TableCell></TableRow></React.Fragment>)}</TableBody></Table></TableContainer>}</Box>;
 })}</Stack>;
}
