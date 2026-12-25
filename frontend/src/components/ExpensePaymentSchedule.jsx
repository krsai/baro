import LocalizedDateField from './LocalizedDateField';
import React from 'react';
import {Box,MenuItem,Stack,TextField,Typography,Table,TableBody,TableCell,TableHead,TableRow,TableContainer} from '@mui/material';
import Alert from "./AppNotice";
import DecimalAmountField from './DecimalAmountField';
import DeleteActionButton from './DeleteActionButton';
import AddActionButton from './AddActionButton';
import {expensePaymentText,paymentStages,paymentStageLabel} from '../constants/expensePaymentSchedule';
import {formatCurrency} from '../utils/currencyFormat';

export function ExpensePaymentScheduleView({rows=[],languageCode}){
 const t=expensePaymentText[languageCode]||expensePaymentText.en;
 if(!rows.length)return null;
 const actual=rows.some(row=>row.paid!==undefined);
 return <Stack spacing={1}><Typography fontWeight={700}>{t.title}</Typography><TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[t.label,t.date,t.currency,t.amount,...(actual?[t.paid,t.remaining]:[])].map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(row=><TableRow key={row.id}><TableCell>{paymentStageLabel(row.label,t)}</TableCell><TableCell>{row.scheduledDate}</TableCell><TableCell>{row.currency}</TableCell>{[row.amount,...(actual?[row.paid,row.remaining]:[])].map((value,index)=><TableCell key={index} align="right">{formatCurrency(value,{currencyCode:row.currency,languageCode})}{actual&&index===1&&(row.payments||[]).map(payment=><Typography key={payment.entryId} variant="caption" display="block">{payment.date}: {formatCurrency(payment.amount,{currencyCode:row.currency,languageCode})}</Typography>)}</TableCell>)}</TableRow>)}</TableBody></Table></TableContainer><Typography variant="caption" color="text.secondary">{t.planned}</Typography></Stack>;
}

const installment=(label,currency,date)=>({id:crypto.randomUUID(),label,scheduledDate:date,currency,amount:''});
export const initialInstallments=currency=>[
 installment('PAYMENT:ADVANCE',currency||'VND',''),
 installment('PAYMENT:BALANCE',currency||'VND',''),
];

export default function ExpensePaymentSchedule({rows=[],onChange,languageCode,disabled,currencies=['VND'],defaultDate=''}){
 const t=expensePaymentText[languageCode]||expensePaymentText.en;
 if(disabled&&rows.some(row=>row.paid!==undefined))return <ExpensePaymentScheduleView rows={rows} languageCode={languageCode}/>;
 const newRow=label=>installment(label,currencies[0]||'VND',defaultDate);
 const change=(id,patch)=>onChange(rows.map(row=>row.id===id?{...row,...patch}:row));
 return <Stack spacing={2} data-testid="expense-payment-schedule">
  {rows.length>0&&<><Box sx={{overflowX:'auto'}}><Stack spacing={2} sx={{minWidth:740,py:1}}>{rows.map((row,index)=><Box key={row.id} sx={{display:'grid',gridTemplateColumns:'24px 140px 168px 100px minmax(180px,1fr) 36px 36px',gap:1,alignItems:'center','& > *':{minWidth:0}}}>
   <Typography variant="body2" fontWeight={700} sx={{width:20}}>{index+1}</Typography>
   <TextField select size="small" label={t.label} value={row.label} disabled={disabled} sx={{width:140}} title={paymentStageLabel(row.label,t)}
    slotProps={{select:{inputProps:{'aria-label':t.label}}}} onChange={event=>change(row.id,{label:event.target.value})}>
    {!paymentStages.has(row.label)&&<MenuItem value={row.label}>{row.label}</MenuItem>}
    {[...paymentStages].map(([value,key])=><MenuItem key={value} value={value}>{t[key]}</MenuItem>)}
   </TextField>
   <LocalizedDateField size="small" type="date" label={t.date} value={row.scheduledDate} disabled={disabled} slotProps={{inputLabel:{shrink:true}}} onChange={event=>change(row.id,{scheduledDate:event.target.value})}/>
   <TextField select size="small" label={t.currency} value={row.currency} disabled={disabled} sx={{width:100}} onChange={event=>change(row.id,{currency:event.target.value,amount:''})}>{[...new Set([...currencies,row.currency])].map(code=><MenuItem key={code} value={code}>{code}</MenuItem>)}</TextField>
   <DecimalAmountField size="small" label={t.amount} currencyCode={row.currency} value={row.amount} disabled={disabled} onValueChange={amount=>change(row.id,{amount})}/>
   <AddActionButton aria-label={t.add} disabled={disabled||rows.length>=50} onClick={()=>onChange([...rows.slice(0,index+1),newRow('PAYMENT:INTERIM'),...rows.slice(index+1)])}/>
   <DeleteActionButton aria-label={t.remove} title={t.remove} disabled={disabled||rows.length<=2} onClick={()=>onChange(rows.filter(item=>item.id!==row.id))}/>
  </Box>)}</Stack></Box><Alert severity="info">{t.planned}</Alert></>}
 </Stack>;
}
