import React from 'react';
import {Box,Button,Stack,Typography,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import {shippingDocumentReviewText} from '../constants/shippingDocumentReview';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

import {diffChars} from 'diff';

function comparisonCells(finding,t){
 const values=[String(finding.expected??''),String(finding.actual??'')];
 const changes=diffChars(...values,{ignoreCase:true,maxEditLength:1500});
 return values.map((value,side)=>{
  const parts=changes?.filter(change=>side?!change.removed:!change.added);
  const chars=Array.from(value);
  let offset=0;
  return <TableCell key={side}>
   <Typography variant="caption" display={{xs:'block',sm:'none'}}>{side?(finding.source==='REREAD'?t.firstRead:t.actual):t.reference}</Typography>
   {side===1&&finding.source==='REREAD'&&<Typography variant="caption" color="text.secondary" display="block">{t.firstRead}</Typography>}
   {!value?'—':parts?.map((part,index)=>{
    const text=chars.slice(offset,offset+part.count).join('');
    offset+=part.count;
    return part.added||part.removed?<Box component="mark" key={index} sx={{
     bgcolor:side?'#ffdfdf':'#fff0b5',color:side?'#941b24':'#694400',fontWeight:700,
     textDecoration:'underline',textUnderlineOffset:'2px',whiteSpace:'pre-wrap'
    }}>{text}</Box>:text;
   })??<mark>{value}</mark>}
   {!side&&finding.documents?.length>0&&<Typography variant="caption" display="block" color="text.secondary">{finding.documents.join(', ')}</Typography>}
  </TableCell>;
 });
}

export default function ShippingDocumentReview({rows,bills,languageCode,onConfirm,disabled,confirmError}){
 const t={...(shippingDocumentReviewText[languageCode]||shippingDocumentReviewText.en),houseBill:'HBL'},documentLabel=(shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en).document;
 if(!bills.length)return null;
 return <Stack spacing={.5} data-document-reviews>{bills.map(bill=>{
  const row=rows.find(item=>item.billId===bill.id),findings=row?.status==='READY'||row?.stale?row?.result?.findings||[]:[];
  const status=!row?t.none:row.stale?t.stale:row.confirmedBy?t.confirmed:row.status==='READY'?(row.result?.checkedCount===0?t.insufficient:findings.length?t.issues+' '+findings.length:t.READY+' · '+t.clear):t[row.status];
  return <Box key={bill.id} data-bill-review={bill.id}>
   <Typography variant="subtitle1" fontWeight={700}>{bill.number} · {status}</Typography>
   {row?.result?.rereadCount>0&&<Typography color="text.secondary" variant="caption">{t.reread} · {row.result.rereadCount}</Typography>}
   {row?.confirmedBy&&<Typography variant="body2" color={row.stale?'text.secondary':'success.main'}>
    {t.confirmed} · {row.confirmedName||row.confirmedBy} · {new Date(row.confirmedAt).toLocaleString(languageCode,{timeZone:'Asia/Ho_Chi_Minh'})}
   </Typography>}
   {findings.length>0&&<TableContainer sx={{mt:1}}>
    <Table size="small" aria-label={bill.number+' · '+t.issues} sx={{
     tableLayout:'fixed',
     '&& td, && th':{verticalAlign:'top',whiteSpace:'pre-wrap',overflowWrap:'anywhere',textOverflow:'clip',px:1.5,py:1.25},
     '& thead th:first-of-type':{width:'16%'},
     '& thead':{display:{xs:'none',sm:'table-header-group'}},
     '& tbody, & tr, & td, & th':{display:{xs:'block',sm:'revert'}}
    }}>
     <TableHead><TableRow><TableCell>{t.field}</TableCell><TableCell>{t.reference}</TableCell><TableCell>{t.actual}</TableCell></TableRow></TableHead>
     <TableBody>{findings.map((finding,index)=><React.Fragment key={index}>
      <TableRow data-review-finding={finding.field}>
       <TableCell component="th" scope="row">
        {t[finding.field]||finding.field}
        <Typography variant="caption" display="block" color="text.secondary">
         {finding.source==='REREAD'?t.reread:finding.source==='RELATED'?t.related:finding.source==='FILE'?t.file:finding.source==='DOCUMENT'?documentLabel:finding.source==='HOUSES'?t.houses:t.transport}
        </Typography>
       </TableCell>
       {comparisonCells(finding,t)}
      </TableRow>
      <TableRow><TableCell colSpan={3}>
       <Typography variant="body2" color="text.secondary">{finding.messages?.[languageCode]||finding.messages?.en}</Typography>
      </TableCell></TableRow>
     </React.Fragment>)}</TableBody>
    </Table>
   </TableContainer>}
   {confirmError===row?.id&&<Typography role="alert" color="error">{t.confirmFailed}</Typography>}
   {!!findings.length&&!row.stale&&!row.confirmedBy&&row.status==='READY'&&
    <Box sx={{display:'flex',justifyContent:'flex-end',my:2}}>
     <Button variant="contained" disabled={disabled} onClick={()=>onConfirm(row.id)}>{t.confirm}</Button>
    </Box>}
  </Box>;
 })}</Stack>;
}
