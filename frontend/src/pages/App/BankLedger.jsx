import InvoiceWriteOffDialog from '../../components/InvoiceWriteOffDialog';
import {invoiceWriteOffText} from '../../constants/invoiceWriteOff';
import {explainUserNotice} from '../../utils/userNotice';
import Dialog from '../../components/AppDialog';
import ListPagination from '../../components/ListPagination';
import {keyboardAction} from '../../utils/keyboardPolicy.mjs';
import SearchInput from '../../components/SearchInput';
import ChangeApprovalDialog from '../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../constants/changeApprovals';
import LedgerActivityTable from '../../components/LedgerActivityTable';
import ResultViewport from '../../components/ResultViewport';
import LedgerBalanceDialog from '../../components/LedgerBalanceDialog';
import {ledgerBalanceText} from '../../constants/ledgerBalance';
import React,{useEffect,useRef,useState} from 'react';
import useSearchDelay from '../../hooks/useSearchDelay';
import {Button,Paper,Stack} from '@mui/material';
import Alert from "../../components/AppNotice";
import dayjs from 'dayjs';
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import SearchPanel from '../../components/SearchPanel';
import DateRangeSelector from '../../components/DateRangeSelector';
import {useAppActions} from '../../context/AppContext';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {bankLedgerMessages} from '../../constants/bankLedgerMessages';
import {ledgerEntryText} from '../../constants/ledgerEntry';
import {ledgerWorkspaceText} from '../../constants/ledgerWorkspace';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const ledgerAccountName=row=>row.displayName||[row.bankName,row.accountNumber].filter(Boolean).join(' / ');
export default function BankLedger(){const {activeOrgId}=useAuth();return <LedgerList key={activeOrgId} orgId={activeOrgId}/>;}
function LedgerList({orgId}){
 const {navigateToPath,showNotification}=useAppActions(),{activeOrgRole}=useAuth(),{languageCode}=useLanguage(),t=bankLedgerMessages[languageCode]||bankLedgerMessages.en,w=ledgerWorkspaceText[languageCode]||ledgerWorkspaceText.en;
 const [writeOffOpen,setWriteOffOpen]=useState(false);
 const writeOffText=invoiceWriteOffText[languageCode]||invoiceWriteOffText.en;
 const [balanceOpen,setBalanceOpen]=useState(false),[search,setSearch]=useState('');
 const b=ledgerBalanceText[languageCode]||ledgerBalanceText.en;
 const [includeDeleted,setIncludeDeleted]=useState(false),[accountId,setAccountId]=useState(''),[data,setData]=useState(null),[start,setStart]=useState(()=>today().slice(0,7)+'-01'),[end,setEnd]=useState(today),[page,setPage]=useState(0),[reload,setReload]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const changeRef=useRef(null),changeText=changeApprovalText[languageCode]||changeApprovalText.en;
 useWorkspaceRefreshOnEvent({orgId,topics:['bank-ledger','business-accounts','business-partners','customers','partners','organization-profile'],isBlocked:balanceOpen||writeOffOpen,onRefresh:()=>setReload(n=>n+1)});
 const searchDelay=useSearchDelay();
 useEffect(()=>{if(!orgId)return;
  const controller=new AbortController();
  const {signal}=controller;
  setLoading(true);setError('');
  const timer=setTimeout(()=>requestJSON(`/bank-ledger/entries${buildQueryString({orgId,accountId:accountId||undefined,includeVoided:0,search,start,end,page})}`,{skipCache:true,signal})
   .then(result=>{
    if(signal.aborted)return;
    setData(result);
    if(accountId&&result.selectedAccountId!==undefined&&result.selectedAccountId!==accountId)setAccountId(result.selectedAccountId);
   })
   .catch(e=>{if(!signal.aborted)setError(explainUserNotice(e, t.errors[e.message]||`${t.failed} ${e.message}`, languageCode));})
   .finally(()=>{if(!signal.aborted)setLoading(false);}),searchDelay(search,200));
  return()=>{clearTimeout(timer);controller.abort();};
 },[orgId,accountId,start,end,page,reload,includeDeleted,search]);
 const l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const accounts=data?.accounts||[],selected=accounts.find(a=>a.id===accountId);
 const editEntry=row=>{if(!row.voidedAt)navigateToPath('/bank-ledger/edit/'+(row.bankFeeParent?.parentEntryId||row.internalTransferSourceId||row.id));};
 const editKey=(event,row)=>{if(event.target===event.currentTarget&&keyboardAction(event,'lookup')==='confirm'){event.preventDefault();editEntry(row);}};
 return <AppPageContainer showWorkspaceViews title={t.title} titleActions={<Stack direction="row" spacing={1} useFlexGap flexWrap="wrap"><Button variant="outlined" onClick={()=>setWriteOffOpen(true)}>{writeOffText.title}</Button>{activeOrgRole==='ADMIN'&&<Button variant="outlined" onClick={()=>setBalanceOpen(true)}>{b.title}</Button>}<Button variant="contained" disabled={!accounts.length} onClick={()=>navigateToPath('/bank-ledger/new'+buildQueryString({accountId:accountId||undefined}))}>{t.addEntry}</Button></Stack>}><PageContentStack>
  <SearchPanel search={<SearchInput value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}}/>} onReset={()=>{setSearch('');setAccountId('');setIncludeDeleted(false);setStart(today().slice(0,7)+'-01');setEnd(today());setPage(0);}} dates={<DateRangeSelector independentDateBounds languageCode={languageCode} startValue={dayjs(start)} endValue={dayjs(end)} onStartChange={d=>{if(d?.isValid()){setStart(d.format('YYYY-MM-DD'));setPage(0);}}} onEndChange={d=>{if(d?.isValid()){setEnd(d.format('YYYY-MM-DD'));setPage(0);}}} minDate={selected?dayjs(selected.openingDate):undefined} maxDate={dayjs(today())}/>}/>
  {error&&<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{error}</Alert>}
  <Paper component={ResultViewport} fillAvailable variant="outlined" sx={{display:'flex',flexDirection:'column',overflow:'hidden','& > .MuiTableContainer-root':{flex:'1 1 0',height:'auto',minHeight:0},'& > [data-list-pagination]':{flexShrink:0}}}><LedgerActivityTable rows={data?.rows||[]} loading={loading} text={t} labels={{...l,delete:changeText.requestDelete}} currencyLabel={w.currency} languageCode={languageCode} onEdit={editEntry} onEditKey={editKey} onDelete={row=>changeRef.current.prepare({menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:row.bankFeeParent?.parentEntryId||row.internalTransferSourceId||row.id,payload:{}})}/><ListPagination languageCode={languageCode} onPrevious={()=>setPage(n=>n-1)} onNext={()=>setPage(n=>n+1)} previousDisabled={!page||loading} nextDisabled={!data?.hasMore||loading} previousLabel={t.previous} nextLabel={t.next}></ListPagination></Paper>
 </PageContentStack>
 {writeOffOpen&&<InvoiceWriteOffDialog key={orgId} orgId={orgId} languageCode={languageCode} onClose={()=>setWriteOffOpen(false)} onChanged={message=>{setReload(n=>n+1);showNotification(message,'success');}}/>}
 <ChangeApprovalDialog ref={changeRef} orgId={orgId} languageCode={languageCode}/>
 {balanceOpen&&activeOrgRole==='ADMIN'&&<LedgerBalanceDialog onNotify={showNotification} orgId={orgId} languageCode={languageCode} onClose={()=>setBalanceOpen(false)}/>}
 </AppPageContainer>;
}
