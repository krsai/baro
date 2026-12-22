import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Stack,TextField,MenuItem,TableContainer,Table,TableHead,TableBody,TableRow,TableCell,Typography,LinearProgress} from '@mui/material';
import Dialog from './AppDialog';
import Alert from './AppNotice';
import SearchInput from './SearchInput';
import AccountingCodeField from './AccountingCodeField';
import DecimalAmountField from './DecimalAmountField';
import ChangeApprovalDialog from './ChangeApprovalDialog';
import CustomDatePicker from './CustomDatePicker';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {formatCurrency} from '../utils/currencyFormat';
import {invoiceWriteOffText} from '../constants/invoiceWriteOff';
import {accountingCodeDescription} from '../utils/accountingCode.mjs';
import dayjs from 'dayjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {usePageDialogs,getDiscardChangesMessage} from './PageDialogProvider';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
const units=value=>{const match=/^(\d{1,20})(?:\.(\d{1,4}))?$/.exec(String(value));return match?BigInt(match[1])*10000n+BigInt((match[2]||'').padEnd(4,'0')):null;};
export default function InvoiceWriteOffDialog({orgId,languageCode,onClose,onChanged}){
 const t=invoiceWriteOffText[languageCode]||invoiceWriteOffText.en;
 const [search,setSearch]=useState(''),[documents,setDocuments]=useState([]),[accounts,setAccounts]=useState([]),[codes,setCodes]=useState([]),[selected,setSelected]=useState(null),[accountId,setAccountId]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[codeId,setCodeId]=useState(null),[date,setDate]=useState(today),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const approval=useRef(null),locked=useRef(false),active=useRef(true);
 const dialogs=usePageDialogs(),dirty=Boolean(selected&&(reason.trim()||codeId||amount!==selected.remaining));
 useUnsavedChanges(dirty||busy);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const close=async()=>{if(locked.current||busy)return;if(dirty&&!await dialogs.confirm(getDiscardChangesMessage(languageCode),{purpose:'discard'}))return;onClose();};
 useEffect(()=>{let live=true;Promise.all([requestJSON('/bank-ledger/accounts'+buildQueryString({orgId}),{skipCache:true}),requestJSON('/transaction-codes'+buildQueryString({orgId}),{skipCache:true})]).then(([a,c])=>{if(live){setAccounts(a.accounts||[]);setCodes(Array.isArray(c)?c:c.rows||[]);}}).catch(()=>{if(live)setError(t.failed);});return()=>{live=false;};},[orgId,reload]);
 useEffect(()=>{let live=true;setLoading(true);const timer=setTimeout(()=>requestJSON('/bank-ledger/evidence/search'+buildQueryString({orgId,type:'INVOICE',writeOffOnly:1,search}),{skipCache:true}).then(result=>{if(live)setDocuments(result.documents||[]);}).catch(()=>{if(live){setDocuments([]);setError(t.failed);}}).finally(()=>{if(live)setLoading(false);}),180);return()=>{live=false;clearTimeout(timer);};},[orgId,search,reload]);
 const matching=accounts.filter(a=>a.currencyCode===selected?.currencyCode&&a.isActive!==false&&a.entityAccount?.isActive!==false);
 const choose=async row=>{if(dirty&&!await dialogs.confirm(getDiscardChangesMessage(languageCode),{purpose:'discard'}))return;setSelected(row);setAmount(row.remaining);setReason('');setCodeId(null);setError('');setAccountId(accounts.find(a=>a.currencyCode===row.currencyCode&&a.isActive!==false&&a.entityAccount?.isActive!==false)?.id||'');};
 const submit=async event=>{event.preventDefault();if(locked.current)return;setError('');const value=units(amount),remaining=units(selected?.remaining);
  if(!selected||!accountId||!codeId||!reason.trim()||reason.trim().length>1000||value==null||value<=0n||remaining==null||value>remaining||selected.currencyCode!=='USD'&&value%10000n||selected.currencyCode==='USD'&&value%100n){setError(t.invalid);return;}
  locked.current=true;setBusy(true);try{
   const parent=crypto.randomUUID(),key=crypto.randomUUID(),payload={clientKey:key,schemaVersion:2,documentVersion:1,evidenceFiles:[],rows:[{clientKey:parent,entryKind:'BANK',accountId,transactionDate:date,direction:'IN',amount:'0',purpose:reason.trim(),remark:reason.trim(),...(selected.accountingCodeId?{accountingCodeId:selected.accountingCodeId}:{}),evidenceType:'INVOICE',evidenceNumber:selected.reference,counterparty:selected.counterparty,expenseItems:[]},{clientKey:crypto.randomUUID(),parentClientKey:parent,entryKind:'WRITEOFF',amount,purpose:reason.trim(),accountingCodeId:codeId}]};
   const result=await approval.current.prepare({menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:key,payload,reason:reason.trim()});
   if(result&&active.current){setSelected(null);setReload(n=>n+1);onChanged?.(t.done);}
  }finally{locked.current=false;if(active.current)setBusy(false);}
 };
 const money=(value,currency)=>formatCurrency(value,{currencyCode:currency,languageCode});
 return <><Dialog open onClose={close} fullWidth maxWidth="lg"><DialogTitle>{t.title}</DialogTitle><DialogContent><Stack spacing={2}>
  <SearchInput value={search} disabled={busy} onChange={event=>{setSearch(event.target.value);setError('');}}/>
  {loading&&<LinearProgress/>}{error&&<Alert severity="error" action={<Button disabled={busy} onClick={()=>{setError('');setReload(n=>n+1);}}>{t.retry}</Button>}>{error}</Alert>}
  <TableContainer sx={{maxHeight:320}}><Table size="small" stickyHeader sx={{minWidth:620}}><TableHead><TableRow>{[t.invoice,t.party,t.currency,t.amount,t.remaining,''].map((label,i)=><TableCell key={i} align={i===3||i===4?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{documents.map(row=><TableRow key={row.selectionKey} selected={selected?.selectionKey===row.selectionKey}><TableCell>{row.reference}</TableCell><TableCell>{row.payee}</TableCell><TableCell>{row.currencyCode}</TableCell><TableCell align="right">{money(row.amount,row.currencyCode)}</TableCell><TableCell align="right">{money(row.remaining,row.currencyCode)}</TableCell><TableCell><Button size="small" disabled={busy||loading} onClick={()=>choose(row)}>{t.select}</Button></TableCell></TableRow>)}{!documents.length&&!loading&&<TableRow><TableCell colSpan={6}>{t.empty}</TableCell></TableRow>}</TableBody></Table></TableContainer>
  {selected&&<Stack component="form" id="invoice-writeoff-form" onSubmit={submit} spacing={2} data-invoice-writeoff><Typography fontWeight={600}>{selected.reference} · {selected.payee}</Typography><Stack direction={{xs:'column',sm:'row'}} spacing={2}>
   <CustomDatePicker label={t.date} value={dayjs(date)} maxDate={dayjs(today())} disabled={busy} onChange={(value,context)=>{if(value?.isValid()&&!context?.validationError)setDate(value.format('YYYY-MM-DD'));}}/>
   <TextField select required fullWidth size="small" label={t.account} value={accountId} disabled={busy} onChange={event=>setAccountId(event.target.value)}>{matching.map(a=><MenuItem key={a.id} value={a.id}>{a.displayName||a.bankName} ({a.currencyCode})</MenuItem>)}</TextField>
   <DecimalAmountField required fullWidth currencyCode={selected.currencyCode} label={t.loss} inputProps={{'aria-label':t.loss}} value={amount} disabled={busy} onValueChange={setAmount}/>
  </Stack>{!matching.length&&<Alert severity="warning">{t.noAccount}</Alert>}<AccountingCodeField codes={codes} value={codeId} onChange={setCodeId} languageCode={languageCode} disabled={busy} direction="OUT"/>{codeId&&<Typography variant="body2">{accountingCodeDescription(codes.find(c=>c.id===codeId),languageCode)}</Typography>}<TextField required fullWidth multiline minRows={2} label={t.reason} value={reason} disabled={busy} inputProps={{maxLength:1000,'aria-label':t.reason}} onChange={event=>setReason(event.target.value)}/><Typography variant="caption" color="text.secondary">{t.noncash}</Typography></Stack>}
 </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={close}>{t.close}</Button>{selected&&<Button type="submit" form="invoice-writeoff-form" variant="contained" disabled={busy||loading||!matching.length}>{t.save}</Button>}</DialogActions></Dialog><ChangeApprovalDialog ref={approval} orgId={orgId} languageCode={languageCode}/></>;
}
