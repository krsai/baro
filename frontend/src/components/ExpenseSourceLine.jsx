import {materialItemName,materialItemSpec,materialItemText} from '../constants/materialItems';
import React,{useState} from 'react';
import {Box,Button,DialogTitle,DialogContent,DialogActions,TableCell,TableRow,Typography,Stack} from '@mui/material';
import AppDialog from './AppDialog';
import ReadOnlyField from './ReadOnlyField';
import RecordDetails from './RecordDetails';
import {TableActionsCell} from './TableActions';
import {ExpensePaymentScheduleView} from './ExpensePaymentSchedule';
import {expensePaymentText} from '../constants/expensePaymentSchedule';
import {accountingCompactText} from '../constants/accountingCompact';
import {TRANSACTION_TEXT,serviceName} from './OutsourcingServiceDialog';
import {expenseLineDescription} from '../utils/expenseCodePresentation.mjs';
import {formatCurrency} from '../utils/currencyFormat';
import {formatNumberWithCommas} from '../utils/numberFormat';

// Saved values only; no option fetching, validation or default-value effects.
export default function ExpenseSourceLine({line,index,labels,languageCode,review=false}){
 const [open,setOpen]=useState(false),t=accountingCompactText[languageCode]||accountingCompactText.en,p=expensePaymentText[languageCode]||expensePaymentText.en,c=TRANSACTION_TEXT[languageCode]||TRANSACTION_TEXT.en;
 const mt=materialItemText[languageCode]||materialItemText.en;
 const currency=line.currency,money=value=>value==null?'—':formatCurrency(value,{currencyCode:currency,languageCode});
 const cells=[[labels.code,line.transactionCode?.code],[labels.description,line.description||expenseLineDescription(line,languageCode)],[labels.currency,currency],[labels.quantity,line.quantity],[labels.unit,line.details?.quantityUnit||(line.unit?serviceName(line.unit,languageCode):null)],[labels.price,line.unitPrice],[labels.vat,line.vatRate]];
 const refs=[line.workOrder?.orderNumber,...(line.referenceLinks||[]).map(row=>row.workOrder?.orderNumber),line.style?.name,...(line.referenceLinks||[]).map(row=>row.style?.name),line.styleProcess?.processName,...(line.processLinks||[]).map(row=>row.styleProcess?.processName)].filter(Boolean);
 return <><TableRow data-testid="expense-line" data-expense-source-line={line.id||line.itemId||index} data-review-highlight={review||undefined} sx={review?{'& > td':{bgcolor:'warning.light'},outline:'2px solid',outlineColor:'warning.main',outlineOffset:-2}:undefined}>
  <TableCell>{index+1}</TableCell>{cells.map(([label,value],i)=>{const numeric=[3,5,6].includes(i);return <TableCell key={i} align={numeric?'right':undefined}><ReadOnlyField hideLabel multiline={i===1} label={label} value={numeric?formatNumberWithCommas(value,{maximumFractionDigits:20,fallback:'—'}):value==null?'':String(value)} sx={numeric?{'& input':{textAlign:'right',fontVariantNumeric:'tabular-nums'}}:undefined}/></TableCell>;})}
  {['subtotal','vatAmount','amount'].map(field=><TableCell key={field} align="right" sx={{whiteSpace:'nowrap',fontWeight:field==='amount'?700:undefined}}>{money(line[field])}</TableCell>)}
  <TableCell><Button size="small" onClick={()=>setOpen(true)}>{line.paymentSchedule?.length?p.split:p.single}</Button></TableCell>
  <TableCell><Button size="small" onClick={()=>setOpen(true)}>{t.itemDetails}</Button></TableCell><TableActionsCell showOpen={false}/>
 </TableRow>
 <AppDialog open={open} onClose={()=>setOpen(false)} fullWidth maxWidth="md"><DialogTitle>{t.itemDetails}</DialogTitle><DialogContent><Stack spacing={2}>
  {refs.length>0&&<Typography sx={{whiteSpace:'pre-wrap'}}>{refs.join(' · ')}</Typography>}
  <RecordDetails framed={false} fields={Object.entries(line.details||{}).filter(([key,value])=>key!=='evidenceFile'&&key!=='quantityUnit'&&value!=null&&value!==''&&typeof value!=='object').map(([key,value])=>({key,label:c[key]||key,value:typeof value==='object'?JSON.stringify(value):String(value)}))}/>
  {line.itemAttributeSnapshot&&<RecordDetails framed={false} fields={Object.entries(line.itemAttributeSnapshot).filter(([,value])=>value&&typeof value==='object'&&(value.name||value.nameEn||value.nameKo||value.code)).map(([key,value])=>({key,label:mt[key]||c[key]||key,value:value[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn']||value.name||value.nameEn||value.code}))}/>}
  {line.materialItemSnapshot&&<Typography>{[materialItemName(line.materialItemSnapshot,languageCode),materialItemSpec(line.materialItemSnapshot)].filter(Boolean).join(' · ')}</Typography>}
  <ExpensePaymentScheduleView rows={line.paymentSchedule||[]} languageCode={languageCode}/>
 </Stack></DialogContent><DialogActions><Button onClick={()=>setOpen(false)}>{t.close}</Button></DialogActions></AppDialog></>;
}
