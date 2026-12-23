import React,{useEffect,useRef,useState} from 'react';
import ListDetailLayout from "./ListDetailLayout";
import {Box,ListItemButton,Button,DialogTitle,DialogContent,DialogActions,Stack,TextField,MenuItem,TableContainer,Table,TableHead,TableBody,TableRow,TableCell,Typography,LinearProgress} from '@mui/material';
import Dialog from './AppDialog';
import Alert from './AppNotice';
import SearchInput from './SearchInput';
import DecimalAmountField from './DecimalAmountField';
import ChangeApprovalDialog from './ChangeApprovalDialog';
import CustomDatePicker from './CustomDatePicker';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {formatCurrency} from '../utils/currencyFormat';
import {invoiceWriteOffText} from '../constants/invoiceWriteOff';
import dayjs from 'dayjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {usePageDialogs,getDiscardChangesMessage} from './PageDialogProvider';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
const units=value=>{const match=/^(\d{1,20})(?:\.(\d{1,4}))?$/.exec(String(value));return match?BigInt(match[1])*10000n+BigInt((match[2]||'').padEnd(4,'0')):null;};
export default function InvoiceWriteOffDialog({orgId,languageCode,onClose,onChanged}){
 const t=invoiceWriteOffText[languageCode]||invoiceWriteOffText.en;
 const [search,setSearch]=useState(''),[documents,setDocuments]=useState([]),[accounts,setAccounts]=useState([]),[history,setHistory]=useState(false),[selected,setSelected]=useState(null),[accountId,setAccountId]=useState(''),[amount,setAmount]=useState(''),[reason,setReason]=useState(''),[date,setDate]=useState(today),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const approval=useRef(null),locked=useRef(false),active=useRef(true);
 const dialogs=usePageDialogs(),dirty=Boolean(selected&&(reason.trim()||amount!==selected.remaining));
 useUnsavedChanges(dirty||busy);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const close=async()=>{if(locked.current||busy)return;if(dirty&&!await dialogs.confirm(getDiscardChangesMessage(languageCode),{purpose:'discard'}))return;onClose();};
 useEffect(()=>{let live=true;requestJSON('/bank-ledger/accounts'+buildQueryString({orgId}),{skipCache:true}).then(a=>{if(live)setAccounts(a.accounts||[]);}).catch(()=>{if(live)setError(t.failed);});return()=>{live=false;};},[orgId,reload]);
 useEffect(()=>{let live=true;setLoading(true);const timer=setTimeout(()=>requestJSON('/bank-ledger/evidence/search'+buildQueryString({orgId,type:'INVOICE',writeOffOnly:1,search}),{skipCache:true}).then(result=>{if(live)setDocuments(result.documents||[]);}).catch(()=>{if(live){setDocuments([]);setError(t.failed);}}).finally(()=>{if(live)setLoading(false);}),180);return()=>{live=false;clearTimeout(timer);};},[orgId,search,reload]);
 const matching=accounts.filter(a=>a.currencyCode===selected?.currencyCode&&a.isActive!==false&&a.entityAccount?.isActive!==false);
 const choose=async row=>{if(selected?.selectionKey===row.selectionKey)return;if(dirty&&!await dialogs.confirm(getDiscardChangesMessage(languageCode),{purpose:'discard'}))return;setSelected(row);setAmount(row.remaining);setReason('');setError('');setAccountId(accounts.find(a=>a.currencyCode===row.currencyCode&&a.isActive!==false&&a.entityAccount?.isActive!==false)?.id||'');};
 const submit=async event=>{event.preventDefault();if(locked.current)return;setError('');const value=units(amount),remaining=units(selected?.remaining);
  if(!selected||!accountId||!reason.trim()||reason.trim().length>1000||value==null||value<=0n||remaining==null||value>remaining||selected.currencyCode!=='USD'&&value%10000n||selected.currencyCode==='USD'&&value%100n){setError(t.invalid);return;}
  locked.current=true;setBusy(true);try{
   const parent=crypto.randomUUID(),key=crypto.randomUUID(),payload={clientKey:key,schemaVersion:2,documentVersion:1,evidenceFiles:[],rows:[{clientKey:parent,entryKind:'BANK',accountId,transactionDate:date,direction:'IN',amount:'0',purpose:reason.trim(),remark:reason.trim(),...(selected.accountingCodeId?{accountingCodeId:selected.accountingCodeId}:{}),evidenceType:'INVOICE',evidenceNumber:selected.reference,counterparty:selected.counterparty,expenseItems:[]},{clientKey:crypto.randomUUID(),parentClientKey:parent,entryKind:'WRITEOFF',amount,purpose:reason.trim()}]};
   const result=await approval.current.prepare({menu:'BANK_LEDGER',operation:'CREATE',sourceKind:'batch',sourceId:key,payload,reason:reason.trim()});
   if(result&&active.current){setSelected(null);setReload(n=>n+1);onChanged?.(t.done);}
  }finally{locked.current=false;if(active.current)setBusy(false);}
 };
 const money=(value,currency)=>formatCurrency(value,{currencyCode:currency,languageCode});
 return <><Dialog open onClose={close} fullWidth maxWidth="lg"><DialogTitle>{t.title}</DialogTitle><DialogContent><Stack spacing={2}>
  <Stack direction="row" spacing={1}>
   <Button disabled={busy} variant={!history?'contained':'outlined'} onClick={()=>setHistory(false)}>{t.title}</Button>
   <Button disabled={busy} variant={history?'contained':'outlined'} onClick={()=>setHistory(true)}>{t.history}</Button>
  </Stack>
  {history?<WriteOffHistory orgId={orgId} t={t} money={money}/>:<ListDetailLayout listWidth="minmax(0, 2fr)" detailWidth="minmax(0, 3fr)" list={<Stack spacing={1.5}>
  <SearchInput value={search} disabled={busy} onChange={event=>{setSearch(event.target.value);setError('');}}/>
  {loading&&<LinearProgress/>}{error&&<Alert severity="error" action={<Button disabled={busy} onClick={()=>{setError('');setReload(n=>n+1);}}>{t.retry}</Button>}>{error}</Alert>}
  <Box sx={{border:1,borderColor:'divider',borderRadius:1,overflow:'hidden'}}>
   <Stack direction="row" justifyContent="space-between" sx={{px:2,py:1,bgcolor:'action.hover',color:'text.secondary',typography:'caption'}}>
    <span>{t.invoice} · {t.party}</span><span>{t.remaining}</span>
   </Stack>
   <Box sx={{maxHeight:{xs:'24dvh',md:'48dvh'},overflowY:'auto'}}>
    {documents.map(row=><ListItemButton key={row.selectionKey} disabled={busy||loading}
     selected={selected?.selectionKey===row.selectionKey} aria-pressed={selected?.selectionKey===row.selectionKey}
     onClick={()=>choose(row)} sx={{py:1.5,gap:1,justifyContent:'space-between',borderTop:1,borderColor:'divider',overflowWrap:'anywhere','&.Mui-selected':{color:'primary.main',boxShadow:'inset 3px 0 currentColor'}}}>
     <Box sx={{minWidth:0}}>
      <Typography variant="body2" fontWeight={600}>{row.reference}</Typography>
      <Typography variant="caption" color="text.secondary">{row.payee}</Typography>
     </Box>
     <Box textAlign="right">
      <Typography variant="body2" fontWeight={600}>{money(row.remaining,row.currencyCode)}</Typography>
      <Typography variant="caption" color="text.secondary">{row.currencyCode}</Typography>
     </Box>
    </ListItemButton>)}
    {!documents.length&&!loading&&<Typography sx={{p:2}}>{t.empty}</Typography>}
   </Box>
  </Box>
 </Stack>} detailSx={{border:1,borderColor:'divider',borderRadius:1,p:{xs:1.5,md:2.5}}}
 detail={!selected?<Typography color="text.secondary" sx={{py:{xs:2,md:16},textAlign:'center'}}>{t.pick}</Typography>:<Stack component="form" id="invoice-writeoff-form" onSubmit={submit} spacing={2} data-invoice-writeoff>
   <Box>
    <Typography variant="subtitle1" fontWeight={700}>{selected.reference}</Typography>
    <Typography variant="body2" color="text.secondary">{selected.payee}</Typography>
   </Box>
   <Stack direction="row" spacing={2} sx={{p:1.5,bgcolor:'action.hover',borderRadius:1}}>
    {[t.amount,t.remaining].map((label,i)=><Box key={label} flex={1}>
     <Typography variant="caption" color="text.secondary">{label} · {selected.currencyCode}</Typography>
     <Typography fontWeight={700} color={i?'primary.main':'text.primary'}>{money(i?selected.remaining:selected.amount,selected.currencyCode)}</Typography>
    </Box>)}
   </Stack>
   <Box sx={{overflowX:'auto',pt:1,pb:0.5,px:0.25}}>
    <Box data-writeoff-fields sx={{display:'grid',gridTemplateColumns:'170px minmax(150px, 1.2fr) minmax(140px, 1fr)',gap:1.5,alignItems:'center','& > *':{minWidth:0,width:'100%'}}}>
   <CustomDatePicker label={t.date} value={dayjs(date)} maxDate={dayjs(today())} disabled={busy} onChange={(value,context)=>{if(value?.isValid()&&!context?.validationError)setDate(value.format('YYYY-MM-DD'));}}/>
   <TextField select required fullWidth size="small" label={t.account} value={accountId} disabled={busy} onChange={event=>setAccountId(event.target.value)}>{matching.map(a=><MenuItem key={a.id} value={a.id}>{a.displayName||a.bankName} ({a.currencyCode})</MenuItem>)}</TextField>
    <DecimalAmountField required fullWidth currencyCode={selected.currencyCode} label={t.loss} inputProps={{'aria-label':t.loss}} value={amount} disabled={busy} onValueChange={setAmount}/>
    </Box>
   </Box>
  {!matching.length&&<Alert severity="warning">{t.noAccount}</Alert>}<TextField required fullWidth multiline minRows={2} label={t.reason} value={reason} disabled={busy} inputProps={{maxLength:1000,'aria-label':t.reason}} onChange={event=>setReason(event.target.value)}/><Typography variant="caption" color="text.secondary">{t.noncash}</Typography></Stack>}
 />}
 </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={close}>{t.close}</Button>{!history&&selected&&<Button type="submit" form="invoice-writeoff-form" variant="contained" disabled={busy||loading||!matching.length}>{t.save}</Button>}</DialogActions></Dialog><ChangeApprovalDialog ref={approval} orgId={orgId} languageCode={languageCode}/></>;
}

function WriteOffHistory({orgId,t,money}){
 const [data,setData]=useState(null);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  let live=true;
  setData(null);
  requestJSON('/bank-ledger/write-offs'+buildQueryString({orgId}),{skipCache:true})
   .then(result=>{if(live)setData(result);})
   .catch(()=>{if(live)setData(false);});
  return ()=>{live=false;};
 },[orgId,reload]);
 if(data===null)return <LinearProgress/>;
 if(!data)return <Stack><Alert severity="error">{t.historyError}</Alert><Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button></Stack>;
 if(!data.rows.length)return <Typography>{t.none}</Typography>;
 return <>
  <Typography fontWeight={600}>{t.total} · {data.totals.map(item=>item.currency+' '+money(item.amount,item.currency)).join(' · ')}</Typography>
  <TableContainer sx={{maxHeight:'55vh'}}><Table size="small" stickyHeader sx={{minWidth:700}}>
   <TableHead><TableRow>{[t.date,t.invoice,t.party,t.currency,t.loss,t.reason].map((label,i)=><TableCell key={label} align={i===4?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>
   <TableBody>{data.rows.map(row=><TableRow key={row.id}>
    <TableCell>{row.date}</TableCell><TableCell>{row.invoice}</TableCell><TableCell>{row.party}</TableCell>
    <TableCell>{row.currency}</TableCell><TableCell align="right">{money(row.amount,row.currency)}</TableCell>
    <TableCell sx={{overflowWrap:'anywhere',maxWidth:360}}>{row.reason}</TableCell>
   </TableRow>)}</TableBody>
  </Table></TableContainer>
 </>;
}
