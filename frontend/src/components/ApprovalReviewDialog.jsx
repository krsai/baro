import ApprovalDecisionReason from './ApprovalDecisionReason';
import InlineAlert from '@mui/material/Alert';
import {LedgerApprovalSource,ExpenseApprovalSource} from './ApprovalFinancialSource';
import {approvalProgressText} from '../constants/approvalProgress';
import {cashScheduleText} from '../constants/cashSchedule';
import {FreightJobDetails} from './FreightJobEditor';
import ApprovalDocumentPreview from './ApprovalDocumentPreview';
import {ApprovalDialogTitle,ApprovalRequestSummary,ApprovalSection} from './ApprovalDialogLayout';
import {approvalSourcePath} from '../utils/approvalSource.mjs';
import ApprovalTranslations from './ApprovalTranslations';
import {TableActionsCell} from './TableActions';
import Dialog from './DashboardDialog';
import TableStatusRow from './TableStatusRow';
import {approvalStepLabels} from '../utils/approvalStepState.mjs';
import ApprovalLineSummary from './ApprovalLineSummary';
import {approvalCardTitle} from '../utils/approvalCard';
import {approvalDecisionNotice,approvalWaitingNotice} from '../utils/approvalDecisionNotice.mjs';
import ApprovalChanges from './ApprovalChanges';
import InvoiceIssuedForm from '../pages/App/invoice/InvoiceIssuedForm';
import {approvalVacancyText} from '../constants/approvalVacancy';
import {approvalBandText} from '../constants/approvalBands';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,CircularProgress,DialogActions,DialogContent,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {approvalReviewText} from '../constants/approvalReview';
import {changeApprovalText,changeApprovalError} from '../constants/changeApprovals';
import {getUiMessage} from '../constants/uiMessages';
import {approvalWorkflowText} from '../constants/approvalWorkflow';
import {expenseApprovalActionsText} from '../constants/expenseApprovalActions';

export function ApprovalReviewTable({rows,languageCode,onView,empty}){
 const t=approvalReviewText[languageCode]||approvalReviewText.en,w=approvalWorkflowText[languageCode]||approvalWorkflowText.en,a=expenseApprovalActionsText[languageCode]||expenseApprovalActionsText.en;
 return <TableContainer><Table data-table-kind="summary" size="small" sx={{minWidth:700}}><TableHead><TableRow>{[w.type,a.number,a.drafter,t.operation,t.date,t.view].map(label=><TableCell key={label} sx={{whiteSpace:'nowrap'}}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(row=><TableRow key={row.kind+':'+row.id} hover><TableCell>{row.menu==='SHIPPING'?(changeApprovalText[languageCode]||changeApprovalText.en).SHIPPING:getUiMessage(row.menu==='INVOICE'?'menu.invoice':row.menu==='BANK_LEDGER'?'menu.bankLedger':'menu.outsourcingRecord','',languageCode)}</TableCell><TableCell sx={{overflowWrap:'anywhere'}}>{row.managementNumber||'—'}</TableCell><TableCell>{row.drafter}</TableCell><TableCell>{row.menu==='INVOICE'&&row.operation==='DELETE'?(changeApprovalText[languageCode]||changeApprovalText.en).requestCancel:t[row.operation]}</TableCell><TableCell sx={{whiteSpace:'nowrap'}}>{row.requestDate}</TableCell><TableActionsCell showOpen={false}><Button size="small" onClick={()=>onView(row)}>{t.view}</Button></TableActionsCell></TableRow>)}{!rows.length&&<TableStatusRow colSpan={6} languageCode={languageCode} message={empty||w.empty}/>}</TableBody></Table></TableContainer>;
}
export default function ApprovalReviewDialog({row,orgId,languageCode,onClose,onDecided,onNavigate}){
 const t=approvalReviewText[languageCode]||approvalReviewText.en,c=changeApprovalText[languageCode]||changeApprovalText.en;
 const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reason,setReason]=useState(''),[reload,setReload]=useState(0),lock=useRef(false),current=useRef('');
 useEffect(()=>()=>{current.current='';},[]);
 const scope=row?`${orgId}:${row.kind}:${row.id}`:'';current.current=scope;const detail=result?.scope===scope?result.value:null;
 useEffect(()=>{setResult(null);setError('');setReason('');setBusy(false);lock.current=false;if(!row)return;let live=true;const controller=new AbortController();requestJSON(`/approval-reviews/${row.kind}/${row.id}`+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(value=>{if(live)setResult({scope,value});}).catch(e=>{if(live&&e.name!=='AbortError')setError(e);});return()=>{live=false;controller.abort();};},[scope,reload]);
 const decide=async decision=>{if(lock.current||!detail?.canDecide)return;if(decision==='REJECTED'&&!reason.trim())return;lock.current=true;setBusy(true);setError('');const submitted=scope;
  const path=row.kind==='CHANGE_APPROVAL'?`/change-approval-requests/${row.id}/decision`:row.kind==='EXPENSE_DELETION'?`/expense-deletion-requests/${row.id}/decision`:`/expense-requests/${row.id}/approval`;
  try{await requestJSON(path+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({decision,reason:reason.trim(),...(row.kind==='EXPENSE_REQUEST'?{version:detail.version}:{})})});emitWorkspaceDataChanged({orgId,source:'approval-review',topics:['expense-approvals','change-approvals','expense-requests','bank-ledger','issued-invoices','shipping']});if(current.current===submitted){onDecided?.();onClose();}}
  catch(e){if(current.current===submitted)setError(e);}finally{if(current.current===submitted){lock.current=false;setBusy(false);}}
 };
 const person=p=>p?[(approvalBandText[languageCode]||approvalBandText.en)[p.orgRole],p.name,p.grade?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn']||p.grade?.name].filter(Boolean).join(' · '):'—';
 const approval={kind:row?.kind,id:row?.id,sourceVersion:detail};
 const evidenceIssue=error?.details?.ledgerEvidenceIssue;
 const issueRef=useRef(null);
 useEffect(()=>{if(evidenceIssue)issueRef.current?.scrollIntoView({block:'nearest'});},[evidenceIssue]);
 const content=source=>{
  if(detail.menu==='SHIPPING')return <FreightJobDetails job={source.shipping}/>;
  if(detail.menu==='INVOICE')return <InvoiceIssuedForm approval={approval} invoice={source.invoice||source.proposedInvoice} languageCode={languageCode} hideSettlementDate/>;
  if(detail.menu==='BANK_LEDGER')return <LedgerApprovalSource reviewItemId={evidenceIssue?.itemId||evidenceIssue?.rowClientKey} approval={approval} source={source} payload={detail.payload||{}} codes={(detail.after?.rows||[]).map(row=>row.accountingCode).filter(Boolean)} orgId={orgId} languageCode={languageCode}/>;
  if(detail.menu==='EXPENSE')return <ExpenseApprovalSource approval={approval} source={source} orgId={orgId} languageCode={languageCode}/>;
  return null;
 };
 return <Dialog languageCode={languageCode} closeDisabled={busy} open={!!row} onClose={()=>{if(!busy)onClose();}} fullWidth maxWidth="lg" aria-labelledby="approval-review-title"><ApprovalDialogTitle titleProps={{id:"approval-review-title"}} languageCode={languageCode} sourcePath={approvalSourcePath(detail,row)} onNavigate={onNavigate} onClose={onClose} disabled={busy||!detail} dirty={!!reason.trim()}>{approvalCardTitle(row,languageCode)}</ApprovalDialogTitle><DialogContent><Stack spacing={1.25}>
 {error&&(evidenceIssue?<InlineAlert ref={issueRef} severity="error" data-ledger-evidence-issue sx={{whiteSpace:'pre-wrap'}}>{changeApprovalError(error,c)}</InlineAlert>:<Alert severity="error" action={!detail&&<Button onClick={()=>setReload(n=>n+1)}>{c.retry}</Button>}>{changeApprovalError(error,c)}</Alert>)}
 {!detail&&!error?<CircularProgress size={24}/>:detail&&<>
<ApprovalTranslations kind={row.kind} id={row.id} sourceVersion={detail} languageCode={languageCode} renderReason={translatedReason=><ApprovalRequestSummary languageCode={languageCode} drafter={person(detail.drafter)} date={row.requestDate} reason={translatedReason} fields={detail.menu==='INVOICE'?[[ (cashScheduleText[languageCode]||cashScheduleText.en).collection,(detail.before?.invoice||detail.before?.proposedInvoice)?.expectedCollectionDate??(detail.before?.invoice||detail.before?.proposedInvoice)?.snapshot?.fields?.expectedCollectionDate]]:detail.menu==='EXPENSE'?[[(cashScheduleText[languageCode]||cashScheduleText.en).payment,detail.before?.document?.scheduledPaymentDate]]:[]}/>}/>

 {detail.operation==='UPDATE'?<><ApprovalDocumentPreview languageCode={languageCode}>{content(detail.before)}</ApprovalDocumentPreview><ApprovalChanges key={scope} detail={detail} languageCode={languageCode}/></>:<ApprovalDocumentPreview detail={detail} source={detail.before} orgId={orgId} languageCode={languageCode}>{content(detail.before)}</ApprovalDocumentPreview>}
 <ApprovalSection title={t.line}><ApprovalLineSummary readOnly languageCode={languageCode} cells={[{key:'drafter',label:t.drafter,name:detail.drafter?.name||'\u2014',status:'drafter',stateLabel:(approvalStepLabels[languageCode]||approvalStepLabels.en).submitted},...detail.approvalLine.map((stage,index)=>({key:'stage-'+index,label:index===detail.approvalLine.length-1?t.final:t.middle+' '+(index+1),name:stage.person?.name||stage.candidates?.map(person=>person.name).join(' / ')||'\u2014',status:({REQUESTED:'pending',WAITING:'waiting',APPROVED:'approved',REJECTED:'rejected',STOPPED:'stopped'})[stage.state]||'unconfirmed',stateLabel:stage.excluded?(approvalProgressText[languageCode]||approvalProgressText.en).excluded:t[stage.state]||stage.state,description:[person(stage.person),stage.state==='REJECTED'?null:stage.reason,stage.delegation?(approvalVacancyText[languageCode]||approvalVacancyText.en).delegated:null].filter(Boolean).join(' \u00b7 ')}))]}/>{detail.approvalLine.filter(stage=>stage.reason||stage.delegation).map((stage,index)=><Box key={index}><Typography variant="caption" display="block">{person(stage.person)}{' \u00b7 '}{stage.state==='REJECTED'?null:stage.reason}{stage.delegation?' \u00b7 '+(approvalVacancyText[languageCode]||approvalVacancyText.en).delegated+' / '+person(stage.originalPerson):''}</Typography>{stage.state==='REJECTED'&&stage.reason&&<ApprovalDecisionReason row={row} detail={detail} reason={stage.reason} languageCode={languageCode}/>}</Box>)} {detail.exempt&&<Typography variant="body2" sx={{mt:1}}>{t.exempt}</Typography>}</ApprovalSection>
 {!detail.canDecide&&<Typography data-approval-decision-notice variant="caption" color="text.secondary">{detail.canDecideReason==='WAITING_FOR_PREVIOUS_STAGE'?approvalWaitingNotice(detail.approvalLine,languageCode):approvalDecisionNotice(detail.canDecideReason,languageCode,t.readonly)}</Typography>}
 {detail.canDecide&&<TextField id="approval-review-reason" fullWidth multiline minRows={1} maxRows={3} size="small" label={t.rejectReason} value={reason} disabled={busy} inputProps={{maxLength:1000}} onChange={e=>setReason(e.target.value)}/>}
 </>}
 </Stack></DialogContent>{detail?.canDecide&&<DialogActions><Button disabled={busy||!reason.trim()} onClick={()=>decide('REJECTED')}>{t.reject}</Button><Button variant="contained" disabled={busy} onClick={()=>decide('APPROVED')}>{t.approve}</Button></DialogActions>}</Dialog>;
}
