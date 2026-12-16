import React,{useEffect,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Typography} from '@mui/material';
import Dialog from './AppDialog';
import Alert from './AppNotice';
import LedgerActivityTable from './LedgerActivityTable';
import ListPagination from './ListPagination';
import {bankLedgerMessages} from '../constants/bankLedgerMessages';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {useAppActions} from '../context/AppContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';

export default function AccountLedgerDialog({orgId,account,start,end,languageCode,onClose}){
 const t=bankLedgerMessages[languageCode]||bankLedgerMessages.en,l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const {navigateToPath}=useAppActions();
 const [page,setPage]=useState(0),[reload,setReload]=useState(0),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(null);
 useEffect(()=>{
  let live=true;const controller=new AbortController();setLoading(true);setError(null);setData(null);
  requestJSON('/bank-ledger/entries'+buildQueryString({orgId,accountId:account.id,start,end,page,includeVoided:0}),{skipCache:true,signal:controller.signal})
   .then(result=>{if(live)setData(result);}).catch(cause=>{if(live&&cause.name!=='AbortError')setError(cause);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;controller.abort();};
 },[orgId,account.id,start,end,page,reload]);
 const open=row=>{onClose();navigateToPath('/bank-ledger/edit/'+(row.bankFeeParent?.parentEntryId||row.internalTransferSourceId||row.id));};
 return <Dialog open onClose={onClose} fullWidth maxWidth="lg" resultLayout="list">
  <DialogTitle>{account.name} · {t.title}</DialogTitle>
  <DialogContent dividers>
   <Typography variant="body2" sx={{mb:2}}>{start} – {end} · {account.currencyCode}</Typography>
   {error&&<Alert cause={error} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</Alert>}
   <LedgerActivityTable rows={data?.rows||[]} loading={loading} text={t} labels={l} currencyLabel={t.currencyCode} languageCode={languageCode} onEdit={open}/>
  </DialogContent>
  <ListPagination languageCode={languageCode} onPrevious={()=>setPage(n=>n-1)} onNext={()=>setPage(n=>n+1)} previousDisabled={!page||loading} nextDisabled={!data?.hasMore||loading}/>
  <DialogActions><Button onClick={onClose}>{t.close}</Button></DialogActions>
 </Dialog>;
}
