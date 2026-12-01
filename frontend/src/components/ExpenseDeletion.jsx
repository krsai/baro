import ApprovalTranslations from './ApprovalTranslations';
import Dialog from './AppDialog';
import ApprovalInboxTable from './ApprovalInboxTable';
import ChangeApprovalDialog from './ChangeApprovalDialog';
import {changeApprovalText} from '../constants/changeApprovals';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,DialogActions,DialogContent,DialogTitle,Stack,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import DeleteActionButton from './DeleteActionButton';
import {expenseDeletionText} from '../constants/expenseDeletion';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged,subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
const changed=orgId=>emitWorkspaceDataChanged({orgId,source:'expense-approval',topics:['expense-approvals','expense-requests']});
export function ExpenseDeletionButton({document,orgId,languageCode}){
 const t=expenseDeletionText[languageCode]||expenseDeletionText.en,approval=changeApprovalText[languageCode]||changeApprovalText.en,changeRef=useRef(null);
 return <span onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>{<DeleteActionButton disabled={!document?.canRequestDeletion||document?.changePending||document?.deletionPending} title={document?.deletionPending?t.pending:document?.bankReconciled?t.linked:document?.changePending?approval.pending:t.request} aria-label={t.request} onClick={()=>changeRef.current.prepare({menu:'EXPENSE',operation:'DELETE',sourceKind:'request',sourceId:String(document.id),version:document.version,payload:{}})}/>}<ChangeApprovalDialog ref={changeRef} orgId={orgId} languageCode={languageCode}/></span>;
}
export function ExpenseDeletionInbox({orgId,languageCode,onNavigate}){
 const t=expenseDeletionText[languageCode]||expenseDeletionText.en;
 const [result,setResult]=useState(null),[reload,setReload]=useState(0),[selected,setSelected]=useState(null),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(false),lock=useRef(false),scope=useRef(orgId);scope.current=orgId;
 useEffect(()=>{setSelected(null);setResult(null);setError(false);setBusy(false);lock.current=false;},[orgId]);
 useEffect(()=>subscribeWorkspaceDataChanged(e=>{if(Number(e.orgId)===Number(orgId)&&e.topics?.some(topic=>['expense-approvals','bank-ledger'].includes(topic)))setReload(n=>n+1);}),[orgId]);
 useEffect(()=>{let live=true;const controller=new AbortController();requestJSON('/expense-deletion-requests'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(rows=>{if(live){setResult({orgId,rows});setError(false);}}).catch(e=>{if(live&&e.name!=='AbortError')setError(true);});return()=>{live=false;controller.abort();};},[orgId,reload]);
 const decide=async()=>{if(lock.current)return;const org=orgId;lock.current=true;setBusy(true);setError(false);try{await requestJSON(`/expense-deletion-requests/${selected.row.id}/decision`+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({decision:selected.decision,reason})});changed(org);if(scope.current===org)setSelected(null);}catch{if(scope.current===org)setError(true);}finally{lock.current=false;if(scope.current===org)setBusy(false);}};
 const rows=result?.orgId===orgId?result.rows:[];
 return <Box data-testid="expense-deletion-inbox" sx={{px:2,pb:1}}>{error&&<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.open}</Button>}>{t.error}</Alert>}{rows.length>0&&<><Typography variant="subtitle2" sx={{py:1}}>{t.inbox} · {rows.length}</Typography><ApprovalInboxTable rows={rows.map(row=>({...row,kindLabel:t.inbox}))} languageCode={languageCode} renderActions={row=><Stack spacing={.5}><Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}><Button size="small" onClick={()=>onNavigate('/outsourcing-record/edit/request/'+row.requestId)}>{t.open}</Button><Button size="small" disabled={!row.canDecide} onClick={()=>{setReason('');setSelected({row,decision:'APPROVED'});}}>{t.approve}</Button>{row.canDecide&&<Button size="small" onClick={()=>{setReason('');setSelected({row,decision:'REJECTED'});}}>{t.reject}</Button>}</Stack>{!row.canDecide&&<Typography variant="caption" color="text.secondary" sx={{maxWidth:260}}>{row.blockedReason==='SELF_REQUEST'?t.selfRequest:t.higherAdmin}<Typography component="span" variant="caption" display="block">{row.eligibleApprovers?.length?t.eligible+': '+row.eligibleApprovers.map(person=>person.name).join(', '):t.noApprover}</Typography></Typography>}</Stack>}/></>}

 <Dialog open={!!selected} onClose={()=>{if(!busy)setSelected(null);}} fullWidth maxWidth="sm"><DialogTitle>{selected?.decision==='APPROVED'?t.confirm:t.rejectTitle}</DialogTitle><DialogContent><Stack spacing={2}>{error&&<Alert severity="error">{t.error}</Alert>}<Typography>{selected?.row.managementNumber} · {selected?.row.drafter}</Typography><Typography sx={{whiteSpace:'pre-wrap'}}>{selected?.row.reason}</Typography>{selected&&<ApprovalTranslations kind="EXPENSE_DELETION" id={selected.row.id} sourceVersion={selected.row} languageCode={languageCode}/>} {selected?.decision==='REJECTED'&&<TextField fullWidth multiline minRows={2} label={t.decisionReason} value={reason} inputProps={{maxLength:1000}} disabled={busy} onChange={e=>setReason(e.target.value)}/>}</Stack></DialogContent><DialogActions><Button variant="contained" disabled={busy||selected?.decision==='REJECTED'&&!reason.trim()} onClick={decide}>{selected?.decision==='APPROVED'?t.approve:t.reject}</Button></DialogActions></Dialog></Box>;
}
