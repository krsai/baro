import LocalizedDateField from './LocalizedDateField';
import {usePageDialogs} from './PageDialogProvider';
import React from 'react';
import {Box,FormControlLabel,Switch,MenuItem,Stack,TextField,Typography,Table,TableBody,TableCell,TableHead,TableRow,TableContainer} from '@mui/material';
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
function ExpensePaymentMode({rows,onChange,t,disabled,newRow}){
 const dialogs=usePageDialogs();
 const [draft,setDraft]=React.useState(null);
 const count=Number(draft);
 const invalid=draft!==null&&(!Number.isInteger(count)||count<2||count>50);
 const resize=async()=>{
  setDraft(null);
  if(disabled||draft===null||invalid||count===rows.length)return;
  // Keep the last payment and its identity when inserting interim payments.
  const next=rows.slice(0,-1);
  if(count<rows.length&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return;
  while(next.length<count-1)next.push(newRow('PAYMENT:INTERIM'));
  onChange([...next.slice(0,count-1),rows.at(-1)]);
 };
 const toggle=async event=>{
  if(event.target.checked)onChange([newRow('PAYMENT:ADVANCE'),newRow('PAYMENT:BALANCE')]);
  else if(!rows.some(row=>row.amount||row.scheduledDate)||await dialogs.confirm(t.discard,{purpose:'discard'}))onChange([]);
 };
 return <Box data-testid="expense-payment-mode" sx={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:1}}>
  <FormControlLabel control={<Switch checked={!!rows.length} disabled={disabled} onChange={toggle}/>} label={t.toggle}/>
  {!!rows.length&&<TextField size="small" type="number" label={t.count} disabled={disabled}
   sx={{width:180}} slotProps={{htmlInput:{min:2,max:50,step:1,inputMode:'numeric'}}}
   value={draft??rows.length} error={invalid} helperText={invalid?'2 – 50':undefined}
   onChange={event=>setDraft(event.target.value)} onBlur={resize}
   onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.target.blur();}}}/>}
 </Box>;
}

export default function ExpensePaymentSchedule({rows=[],onChange,languageCode,disabled,currencies=['VND'],defaultDate='',showMode=true}){
 const t=expensePaymentText[languageCode]||expensePaymentText.en;
 if(disabled&&rows.some(row=>row.paid!==undefined))return <ExpensePaymentScheduleView rows={rows} languageCode={languageCode}/>;
 const newRow=label=>installment(label,currencies[0]||'VND',defaultDate);
 const change=(id,patch)=>onChange(rows.map(row=>row.id===id?{...row,...patch}:row));
 return <Stack spacing={2} data-testid="expense-payment-schedule">
  {showMode&&<ExpensePaymentMode key={rows.length} rows={rows} onChange={onChange} t={t} disabled={disabled} newRow={newRow}/>}
  {rows.length>0&&<><Typography fontWeight={700}>{t.title}</Typography>{rows.map((row,index)=><Box key={row.id} sx={{display:'flex',gap:1,flexWrap:'wrap',alignItems:'center'}}>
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
  </Box>)}<Alert severity="info">{t.planned}</Alert></>}
 </Stack>;
}
