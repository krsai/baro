import {ApprovalSource,ApprovalFilter} from '../../components/ApprovalFeed';
import {PageResultTable} from '../../components/ResultViewport';
import ApprovalReasonField from '../../components/ApprovalReasonField';
import {personalWorkspaceText} from '../../constants/personalWorkspace';
import LeaveBalanceManager from '../../components/LeaveBalanceManager';
import {explainUserNotice} from '../../utils/userNotice';
import NumericTextField from '../../components/NumericTextField';
import {ApprovalDialogTitle,ApprovalRequestSummary} from '../../components/ApprovalDialogLayout';
import useWorkspaceParams from '../../hooks/useWorkspaceParams';
import ApprovalTranslations from '../../components/ApprovalTranslations';
import LocalizedDateField from '../../components/LocalizedDateField';
import Dialog from '../../components/AppDialog';
import TableStatusRow from '../../components/TableStatusRow';
import StatusLabel from '../../components/StatusLabel';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import dayjs from 'dayjs';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {IconButton,Popover,Box,Button,Checkbox,FormControlLabel,DialogActions,DialogContent,MenuItem,Paper,Stack,Table,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import AppPageContainer from '../../components/AppPageContainer';
import SearchPanel from '../../components/SearchPanel';
import SearchInput from '../../components/SearchInput';
import SearchableSelect from '../../components/SearchableSelect';
import DateRangeSelector from '../../components/DateRangeSelector';
import SaveButton from '../../components/SaveButton';
import ApprovalStageFlow from '../../components/ApprovalStageFlow';
import ApprovalLineSummary from '../../components/ApprovalLineSummary';
import ApprovalPersonSelect from '../../components/ApprovalPersonSelect';
import {approvalBandText} from '../../constants/approvalBands';
import {usePageDialogs} from '../../components/PageDialogProvider';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import {workTimeText} from '../../constants/workTime';
import {initialChoice} from '../../utils/initialChoice.mjs';

import DocumentEvidenceFiles from '../../components/DocumentEvidenceFiles';
import {RecordInteractionScope,RecordRow} from '../../components/RecordInteraction';
import {TableActionsHeader,TableActionsCell} from '../../components/TableActions';

const guides={
 ko:['휴가 신청 안내','오전 반차는 14:00 이전에 출근하세요.','오후 반차는 11:00 이후에 퇴근하세요.','병가는 사후 신청할 수 있습니다. 본인 명의의 병원 증명서를 첨부하고 발급 병원과 발급일을 확인하세요.'],
 en:['Leave request guidelines','For morning leave, clock in before 14:00.','For afternoon leave, clock out no earlier than 11:00.','You can request sick leave afterwards. Attach a medical certificate in your name and confirm the issuing hospital and date.'],
 vi:['Hướng dẫn xin nghỉ phép','Nghỉ buổi sáng thì phải chấm công vào trước 14:00.','Nghỉ buổi chiều thì chỉ được chấm công ra từ 11:00 trở đi.','Có thể xin nghỉ bệnh sau khi nghỉ. Đính kèm giấy chứng nhận của bệnh viện mang tên người nghỉ và xác nhận bệnh viện cấp cùng ngày cấp.']
};

function HalfDayGuide({guide,kind}){
 return <Stack role="note" aria-live="polite" sx={{bgcolor:'action.hover',borderRadius:1,p:1.25}}>
  <Typography variant="body2" fontWeight={kind==='ANNUAL_AM'?700:400}>{guide[1]}</Typography>
  <Typography variant="body2" fontWeight={kind==='ANNUAL_PM'?700:400}>{guide[2]}</Typography>
 </Stack>;
}

function LeaveGuide({t,guide}){
 const [anchor,setAnchor]=useState(null);
 return <>
  <IconButton aria-label={guide[0]} title={guide[0]} aria-expanded={!!anchor} onClick={event=>setAnchor(event.currentTarget)}>
   <InfoOutlinedIcon fontSize="small"/>
  </IconButton>
  <Popover open={!!anchor} anchorEl={anchor} onClose={()=>setAnchor(null)} anchorOrigin={{vertical:'bottom',horizontal:'right'}} transformOrigin={{vertical:'top',horizontal:'right'}}>
   <Stack spacing={1.5} sx={{p:2,maxWidth:380}} role="dialog" aria-label={guide[0]}>
    <Typography variant="subtitle1" fontWeight={700}>{guide[0]}</Typography>
    <HalfDayGuide guide={guide}/>
    <Typography variant="body2">{t.rules} {t.lateWarning}</Typography>
    <Typography variant="body2">{guide[3]}</Typography>
    <Button sx={{alignSelf:'flex-end'}} onClick={()=>setAnchor(null)}>{t.close}</Button>
   </Stack>
  </Popover>
 </>;
}

const kinds=['HALF_DAY','ANNUAL','SICK'];
const requestKindForChoice=value=>value==='HALF_DAY'?'ANNUAL_AM':value;
const defaults=()=>({start:dayjs().startOf('month'),end:dayjs().endOf('month')});
const tone={APPROVED:'success',REJECTED:'error',PENDING:'info',CANCELLED:'warning',WITHDRAWN:'default'};
const errorText=(t,e)=>t.errors[e?.message]||t.error;
export default function WorkTimeRequests({mode='personal'}={}){const {activeOrgId}=useAuth();return <CompanyRequests key={String(activeOrgId)+mode} orgId={activeOrgId} mode={mode}/>;}
function leaveApprovalStages(detail){
 const next=detail.steps.find(step=>!detail.decisions.some(decision=>decision.position===step.position));
 const stopped=['REJECTED','WITHDRAWN','CANCELLED'].includes(detail.status);
 return detail.steps.map(step=>{
  const decision=detail.decisions.find(row=>row.position===step.position);
  const status=decision?.decision==='APPROVED'?'approved':decision?.decision==='REJECTED'?'rejected':stopped?'stopped':step.position===next?.position?'pending':'waiting';
  return {key:String(step.position),role:step.role,employeeId:step.employeeId,candidates:[step.employee],status,reason:decision?.reason};
 });
}
function InboxDialogs({children}){return <>{children}</>;}
function CompanyRequests({orgId,mode}){
 const {languageCode}=useLanguage(),t=workTimeText[languageCode]||workTimeText.en,personal=personalWorkspaceText[languageCode]||personalWorkspaceText.en,{showNotification,navigateToPath}=useAppActions(),dialogs=usePageDialogs();
 const inboxStatus=React.useContext(ApprovalFilter);
 const allPending=mode==='inbox'&&inboxStatus==='UNAPPROVED';
 const [period,setPeriod]=useState(defaults),[query,setQuery]=useState(''),[serverQuery,setServerQuery]=useState(''),[localStatus,setStatus]=useState(''),[catalog,setCatalog]=useState(null),[result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[reload,setReload]=useState(0);
 const status=allPending?'PENDING':inboxStatus==='ALL'?'':inboxStatus||localStatus;
 const [form,setForm]=useState(null),[initial,setInitial]=useState(''),[detail,setDetail]=useState(null),[detailId,setDetailId]=useState(null),[busy,setBusy]=useState(false),[minutes,setMinutes]=useState(''),[decisionReason,setDecisionReason]=useState(''),[balance,setBalance]=useState(null);

 const [attachmentBusy,setAttachmentBusy]=useState(false);
 const [certificateReviewed,setCertificateReviewed]=useState(false);
 const canDraftSelf=catalog?.canDraft??(catalog?.actor.orgRole=== 'ADMIN'||catalog?.policy.drafterRoles.includes(catalog?.actor.orgRole));
 const [params]=useWorkspaceParams();
 const linkedRequest=params.get('requestId');
 useEffect(()=>{const id=linkedRequest;if(id&&/^[-\w]{1,100}$/.test(id))setDetailId(id);},[linkedRequest]);
 const detailHeading=useRef(null),lock=useRef(false),live=useRef(true),dirty=!!form&&JSON.stringify(form)!==initial;
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);useUnsavedChanges(dirty);
 const api=useCallback((path,options={})=>requestJSON('/work-time'+path+(path.includes('?')?'&':'?')+'orgId='+encodeURIComponent(orgId)+'&view='+mode,{...options,skipCache:true}),[orgId,mode]);
 useEffect(()=>{const timer=setTimeout(()=>setServerQuery(query),250);return()=>clearTimeout(timer);},[query]);
 const refresh=useCallback(()=>setReload(v=>v+1),[]);
 useWorkspaceRefreshOnEvent({orgId,topics:['work-time','work-time-policy','employees','attendance','holidays'],isBlocked:!!form||busy||!!detailId,onRefresh:refresh});
 // Employee choices and policy depend on the workspace and refresh cycle, not list filters.
 const catalogRead=useRef(null);
 useEffect(()=>{
  let alive=true;
  const controller=new AbortController();
  setLoading(true);setError('');
  if(catalogRead.current?.api!==api||catalogRead.current.reload!==reload){
   const read={api,reload,promise:api('/catalog')};
   catalogRead.current=read;
   read.promise.catch(()=>{if(catalogRead.current===read)catalogRead.current=null;});
  }
  Promise.all([catalogRead.current.promise,api('/requests'+buildQueryString({start:period.start.format('YYYY-MM-DD'),end:period.end.format('YYYY-MM-DD'),q:serverQuery,status,...(allPending?{allPending:1,status:'PENDING'}:{})}),{signal:controller.signal})]).then(([c,r])=>{if(alive){setCatalog(mode==='personal'?{...c,canProxy:false,employees:c.employees.filter(p=>p.id===c.actor.id)}:c);setResult(r);}}).catch(e=>{if(alive){setResult(null);setError(explainUserNotice(e, errorText(t,e), languageCode));}}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;controller.abort();};},[api,period,reload,serverQuery,status,allPending]);
 // api() appends company scope to paths that may already contain a query string.
 useEffect(()=>{if(!detailId)return;let alive=true;setDetail(current=>current?.id===detailId?current:null);api('/requests/'+detailId).then(d=>{if(alive){setDetail(d);setMinutes(String(d.requestedMinutes||''));setDecisionReason('');setCertificateReviewed(false);}}).catch(e=>{if(alive)setError(explainUserNotice(e, errorText(t,e), languageCode));});return()=>{alive=false;};},[api,detailId,reload]);
 useEffect(()=>{setBalance(null);if(!form?.employeeId||!form.startDate)return;let alive=true;api('/balance'+buildQueryString({employeeId:form.employeeId,year:form.startDate.slice(0,4)})).then(d=>{if(alive)setBalance(d.remaining);}).catch(e=>{if(alive)setError(explainUserNotice(e, errorText(t,e), languageCode));});return()=>{alive=false;};},[api,form?.employeeId,form?.startDate,reload]);
 const begin=(original=null,operation='CREATE')=>{setDetailId(null);setDetail(null);const selectedPolicy=catalog.policies?.[operation]||catalog.policy;const f={operation,policyRevision:selectedPolicy.revision,employeeId:original?.employeeId||(canDraftSelf?catalog.actor.id:catalog.employees.find(p=>p.id!==catalog.actor.id)?.id),kind:original?.kind||requestKindForChoice(initialChoice(kinds)),startDate:original?.startDate||dayjs(catalog.today||dayjs().format('YYYY-MM-DD')).add(1,'day').format('YYYY-MM-DD'),endDate:original?.endDate||dayjs(catalog.today||dayjs().format('YYYY-MM-DD')).add(1,'day').format('YYYY-MM-DD'),files:original?.files||[],medicalCertificate:original?.policy?.medicalCertificate||{patientName:catalog.employees.find(p=>p.id===catalog.actor.id)?.name||'',hospital:'',issuedDate:catalog.today||dayjs().format('YYYY-MM-DD'),confirmed:false},reviewerId:null,reason:'',clientKey:crypto.randomUUID(),...(original?{sourceRequestId:original.id,sourceRevision:original.revision,...(operation==='DELETE'?{cancelsRequestId:original.id}:{})}:{})};setInitial(JSON.stringify(f));setForm(f);setError('');};
 const patch=(key,value)=>setForm(f=>({...f,[key]:value,...(key==='employeeId'?{medicalCertificate:{...f.medicalCertificate,patientName:catalog.employees.find(p=>p.id===value)?.name||'',confirmed:false}}:{}),...(key==='startDate'&&['OVERTIME','SPECIAL','ANNUAL_AM','ANNUAL_PM'].includes(f.kind)?{endDate:value}:{}),...(key==='kind'&&['OVERTIME','SPECIAL','ANNUAL_AM','ANNUAL_PM'].includes(value)?{endDate:f.startDate}:{})}));
 const run=async(action)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await action();if(live.current){showNotification(t.saved,'success');refresh();emitWorkspaceDataChanged({orgId,topics:['work-time','payroll-sources','employee-leaves']});}}catch(e){if(live.current)setError(explainUserNotice(e, errorText(t,e), languageCode));}finally{lock.current=false;if(live.current)setBusy(false);}};
 const reloadFormPolicy=async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{const c=await api('/catalog');if(live.current){setCatalog(c);setForm(f=>f?{...f,policyRevision:(c.policies?.[f.operation]||c.policy).revision}:f);setError('');refresh();}}catch(e){if(live.current)setError(explainUserNotice(e, errorText(t,e), languageCode));}finally{lock.current=false;if(live.current)setBusy(false);}};
 const submit=()=>{if(attachmentBusy)return;return run(async()=>{const payload={...form,attachmentIds:(form.files||[]).map(f=>f.path.split('/')[2])};delete payload.files;const d=await api('/requests',{method:'POST',body:JSON.stringify(payload)});if(live.current){setForm(null);setDetailId(d.id);}});};
 const decide=decision=>run(async()=>{const d=await api('/requests/'+detail.id+'/decision',{method:'POST',body:JSON.stringify({decision,revision:detail.revision,reason:decisionReason,certificateReviewed,approvedMinutes:Number(minutes)})});if(live.current)setDetail(d);});
 const closeForm=async()=>{if(busy||attachmentBusy)return false;if(dirty&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return false;setForm(null);setError('');return true;};
 const visibleStatus=allPending?'PENDING':status;
 const rows=(result?.rows||[]).filter(r=>(!visibleStatus||r.status===visibleStatus)&&(!query||[r.employee.name,r.employee.employeeNo,r.drafter.name,r.reason].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())));
 const formPolicy=catalog?.policies?.[form?.operation]||catalog?.policy;
 const restrictedEdit=form?.operation==='UPDATE'&&catalog?.actor?.orgRole!=='ADMIN'&&form.startDate<=catalog?.today;
 const guide=guides[languageCode]||guides.en;
 const isLate=form&&form.operation!=='DELETE'&&form.kind.startsWith('ANNUAL')&&form.startDate<=(catalog?.today||dayjs().format('YYYY-MM-DD'));
 const half=form&&['ANNUAL_AM','ANNUAL_PM'].includes(form.kind),single=half||form&&['OVERTIME','SPECIAL'].includes(form.kind);
 const layout={ko:{period:'신청 기간',approval:'결재선',reviewer:'추가 관리자'},en:{period:'Leave period',approval:'Approval',reviewer:'Additional administrator'},vi:{period:'Thời gian nghỉ',approval:'Phê duyệt',reviewer:'Quản trị bổ sung'}}[languageCode]||{period:'Leave period',approval:'Approval',reviewer:'Additional administrator'};
 const searchPanel=<SearchPanel search={<SearchInput value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search}/>} filters={!inboxStatus&&<TextField select label={t.status} value={status} onChange={e=>setStatus(e.target.value)} sx={{minWidth:170}}><MenuItem value="">{t.all}</MenuItem>{Object.keys(tone).map(k=><MenuItem key={k} value={k}>{t[k]}</MenuItem>)}</TextField>} dates={!allPending&&<DateRangeSelector startValue={period.start} endValue={period.end} onStartChange={value=>{if(value?.isValid())setPeriod(p=>({...p,start:value}));}} onEndChange={value=>{if(value?.isValid())setPeriod(p=>({...p,end:value}));}}/>} onReset={()=>{setPeriod(defaults());setQuery('');setStatus('');}}/>;
 const Container=inboxStatus?InboxDialogs:AppPageContainer;
 return <Container header={mode==='inbox'?<></>:undefined} title={mode==='management'?personal.leaveManagement:mode==='inbox'?personal.leaveApprovals:t.title} titleActions={mode!=='inbox'&&<Stack direction="row" spacing={1}><LeaveGuide t={t} guide={guide}/>{mode==='management'&&catalog?.canManage&&<LeaveBalanceManager orgId={orgId} employees={catalog.employees} languageCode={languageCode}/>}<Button variant="contained" disabled={loading||!catalog||catalog.approvalConfigured===false||!(canDraftSelf||catalog?.canProxy)} onClick={()=>begin()}>{t.new}</Button></Stack>}>
  {mode==='personal'&&!loading&&result?.warnings?.map(day=><Alert key={day.workDate} severity="warning">
    {day.workDate} · {languageCode==='ko'
      ? (day.kind==='ANNUAL_AM'?'오전':'오후')+' 반차 경고 · 출퇴근 기록에 따라 연차 0.5일이 차감되었습니다. 기록이 다르면 관리자에게 정정을 요청하세요.'
      : languageCode==='vi'
        ? 'Cảnh báo nghỉ '+(day.kind==='ANNUAL_AM'?'buổi sáng':'buổi chiều')+' · Đã trừ 0,5 ngày phép theo giờ chấm công. Nếu có sai sót, hãy yêu cầu quản lý điều chỉnh.'
        : (day.kind==='ANNUAL_AM'?'Morning':'Afternoon')+' half-day warning · Attendance deducted 0.5 day from your annual leave. Ask your manager to correct inaccurate records.'}
  </Alert>)}
  {catalog?.approvalConfigured===false&&<Alert severity="warning">{t.noPolicy}</Alert>}
  {inboxStatus?<ApprovalSource name="leave" loading={loading||(!result&&!error)}
   controls={(!allPending||result?.hasMore||query)&&searchPanel}
   error={(error||result?.hasMore)&&<>{error&&!form&&!detailId&&<Alert severity="error" action={<Button onClick={refresh}>{t.retry}</Button>}>{error}</Alert>}{result?.hasMore&&<Alert severity="warning">{t.more}</Alert>}</>}
   items={rows.map(r=>({
    id:r.id,date:r.createdAt,label:[r.cancelsRequestId?t.cancelRequest:t[r.policy?.operation],t[r.kind]].filter(Boolean).join(' · '),
    content:<Button fullWidth sx={{justifyContent:'space-between',gap:1,textAlign:'left',color:'text.primary'}} onClick={()=>{setError('');setDetailId(r.id);}}>
     <span>{r.employee.name} · {r.startDate} – {r.endDate} · {t.drafter} {r.drafter.name}</span><RequestStatus row={r} t={t}/>
    </Button>
   }))}/>:<>
  {searchPanel}
  {error&&!form&&!detailId&&<Alert severity="error" action={<Button onClick={refresh}>{t.retry}</Button>}>{error}</Alert>}{result?.hasMore&&<Alert severity="warning">{t.more}</Alert>}
  <Paper variant="outlined"><PageResultTable><Table data-table-kind="records" size="small"><TableHead><TableRow>{[t.status,t.start,t.end,t.employee,t.kind,t.drafter].map(k=><TableCell key={k}>{k}</TableCell>)}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead><RecordInteractionScope>{rows.map(r=><RecordRow openPresentation="modal" recordKey={r.id} onOpen={()=>{setError('');setDetailId(r.id);}} key={r.id} data-cancelled={r.status==='CANCELLED'}><TableCell><RequestStatus row={r} t={t}/></TableCell><TableCell>{r.startDate}</TableCell><TableCell>{r.endDate}</TableCell><TableCell>{r.employee.name}</TableCell><TableCell>{r.policy?.operation&&r.policy.operation!=='CREATE'?t[r.policy.operation]+' · ':r.cancelsRequestId?t.cancelRequest+' · ':''}{t[r.kind]}</TableCell><TableCell>{r.drafter.name}</TableCell><TableActionsCell languageCode={languageCode}/></RecordRow>)}{!rows.length&&<TableStatusRow colSpan={7} languageCode={languageCode} loading={loading} error={Boolean(error)} loaded={Boolean(result)} onRetry={()=>setReload(v=>v+1)}/>}</RecordInteractionScope></Table></PageResultTable></Paper>
  </>}
  <Dialog open={!!form} onClose={closeForm} fullWidth maxWidth="sm" data-testid="leave-request-form"><ApprovalDialogTitle closeGuardsDraft languageCode={languageCode} sourcePath={form?.sourceRequestId?(mode==='management'?'/leave-management':mode==='inbox'?'/approval-inbox':'/work-time')+'?requestId='+encodeURIComponent(form.sourceRequestId):null} disabled={busy||attachmentBusy} onClose={closeForm}>{form?.operation==='DELETE'?t.delete:form?.operation==='UPDATE'?t.edit:t.new}</ApprovalDialogTitle><DialogContent><Stack spacing={2.5} sx={{pt:.5}}>
   {error&&<Alert severity="error" action={<Button disabled={busy} onClick={reloadFormPolicy}>{t.refresh}</Button>}>{error}</Alert>}
   <Box data-leave-identity sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:2}}>
   <SearchableSelect label={t.employee} options={catalog?.employees||[]} value={catalog?.employees.find(p=>p.id===form?.employeeId)||null} onChange={(_,p)=>patch('employeeId',p?.id||null)} getOptionLabel={p=>p.name} isOptionEqualToValue={(a,b)=>a.id===b.id} getOptionDisabled={p=>p.id===catalog?.actor.id&&!canDraftSelf} disabled={busy||attachmentBusy||!!form?.sourceRequestId||mode==='personal'||!catalog?.canProxy}/>
   <TextField select label={t.kind} value={half?'HALF_DAY':form?.kind||initialChoice(kinds)} onChange={e=>patch('kind',requestKindForChoice(e.target.value))} disabled={busy||attachmentBusy||!!form?.cancelsRequestId}>{(form?.cancelsRequestId&&!half&&!kinds.includes(form.kind)?[form.kind]:kinds).map(k=><MenuItem key={k} value={k}>{t[k]}</MenuItem>)}</TextField>
   </Box>
   <Paper variant="outlined" data-leave-period sx={{p:2,bgcolor:'action.hover'}}><Stack spacing={2}><Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}><Typography variant="subtitle2">{layout.period}</Typography>{form?.kind.startsWith('ANNUAL')&&balance!=null&&<StatusLabel tone={balance<0?'red':'blue'} label={`${t.remaining}: ${balance}`}/>}</Stack>
   <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:half?'minmax(0,1fr) minmax(120px,.6fr)':single?'minmax(0,1fr)':'repeat(2,minmax(0,1fr))'},gap:2}}>{(single?['startDate']:['startDate','endDate']).map((key,i)=><LocalizedDateField fullWidth sx={{width:'100%',minWidth:0}} key={key} label={single?t.date:i?t.end:t.start} type="date" value={form?.[key]||''} InputLabelProps={{shrink:true}} onChange={e=>patch(key,e.target.value)} disabled={busy||!!form?.cancelsRequestId}/>)}{half&&<TextField fullWidth select label={t.halfPeriod} value={form.kind} onChange={e=>patch('kind',e.target.value)} disabled={busy||!!form?.cancelsRequestId}>{['ANNUAL_AM','ANNUAL_PM'].map(k=><MenuItem key={k} value={k}>{k==='ANNUAL_AM'?t.morning:t.afternoon}</MenuItem>)}</TextField>}</Box>
   {half&&!form.cancelsRequestId&&<HalfDayGuide guide={guide} kind={form.kind}/>}
   </Stack></Paper>
   {!form?.cancelsRequestId&&form?.kind==='SICK'&&<>
    <DocumentEvidenceFiles orgId={orgId} purpose="SICK_LEAVE" title={t.certificate} attachmentOnly value={form.files||[]} onChange={files=>patch('files',files)} disabled={busy} onBusyChange={setAttachmentBusy} languageCode={languageCode}/>
    <TextField required label={t.patientName} value={catalog?.employees.find(p=>p.id===form.employeeId)?.name||''} slotProps={{input:{readOnly:true}}}/>
    <TextField required label={t.hospital} value={form.medicalCertificate?.hospital||''} onChange={e=>patch('medicalCertificate',{...form.medicalCertificate,patientName:catalog?.employees.find(p=>p.id===form.employeeId)?.name||'',hospital:e.target.value})} disabled={busy||attachmentBusy} inputProps={{maxLength:1000}}/>
    <LocalizedDateField label={t.issuedDate} type="date" value={form.medicalCertificate?.issuedDate||''} onChange={e=>patch('medicalCertificate',{...form.medicalCertificate,issuedDate:e.target.value})} disabled={busy||attachmentBusy} InputLabelProps={{shrink:true}}/>
    <FormControlLabel label={t.certificateConfirm} control={<Checkbox checked={form.medicalCertificate?.confirmed===true} disabled={busy||attachmentBusy} onChange={(_,confirmed)=>patch('medicalCertificate',{...form.medicalCertificate,patientName:catalog?.employees.find(p=>p.id===form.employeeId)?.name||'',confirmed})}/>}/>
   </>}
   {restrictedEdit?<Typography variant="body2" color="warning.main">{t.adminOnly}</Typography>:isLate&&<Alert severity="warning">{t.lateWarning}</Alert>}
   <Typography variant="body2">{t.drafter}: {catalog?.actor.name}</Typography>
   <Paper variant="outlined" sx={{p:2}}><Stack spacing={1.5}><Typography variant="subtitle2">{layout.approval}</Typography><LeaveRequestApprovalSummary catalog={{...catalog,policy:formPolicy}} languageCode={languageCode}/>
   {!!formPolicy?.approverIds?.length&&<ApprovalReasonField languageCode={languageCode} value={form?.reason||''} onChange={value=>patch('reason',value)} disabled={busy}/>}
   {!!formPolicy?.approverIds?.length&&!form?.cancelsRequestId&&<ApprovalPersonSelect fullWidth languageCode={languageCode} textFieldProps={{label:layout.reviewer}} options={(catalog?.reviewers||[]).filter(p=>p.id!==form?.employeeId&&p.id!==catalog?.actor.id)} value={catalog?.reviewers?.find(p=>p.id===form?.reviewerId)||null} getOptionLabel={p=>p.name} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,p)=>patch('reviewerId',p?.id||null)} disabled={busy||attachmentBusy}/>}<Typography variant="caption" color="text.secondary">{formPolicy?.approverIds?.length&&!form?.cancelsRequestId?t.adminReviewer:null}</Typography></Stack></Paper>

  </Stack></DialogContent><DialogActions><Button disabled={busy||attachmentBusy} onClick={closeForm}>{t.close}</Button><SaveButton loading={busy} disabled={!!formPolicy?.approverIds?.length&&!form?.reason?.trim()||restrictedEdit||attachmentBusy||!form?.employeeId||(!form?.cancelsRequestId&&form?.kind==='SICK'&&(!form.files?.length||!form.medicalCertificate?.confirmed||!form.medicalCertificate?.hospital?.trim()))} onClick={submit}>{t.submit}</SaveButton></DialogActions></Dialog>
  <Dialog open={!!detailId} onClose={busy?undefined:()=>{setDetailId(null);setError('');}} fullWidth maxWidth="lg"><ApprovalDialogTitle initialFocus languageCode={languageCode} titleProps={{ref:detailHeading,tabIndex:-1,'data-work-time-detail-heading':'true'}} sourcePath={detail?'/work-time?requestId='+encodeURIComponent(detail.cancelsRequestId||detail.id):null} onClose={()=>{setDetailId(null);setError('');}} disabled={busy} dirty={!!decisionReason.trim()}>{t.detail}</ApprovalDialogTitle><DialogContent><Stack spacing={2}>{error&&<Alert severity="error" action={<Button onClick={refresh}>{t.refresh}</Button>}>{error}</Alert>}{detail&&<>
   <Typography data-cancelled-content={detail.status==='CANCELLED'}>{detail.employee.name} · {detail.policy?.operation&&detail.policy.operation!=='CREATE'?t[detail.policy.operation]+' · ':detail.cancelsRequestId?t.cancelRequest+' · ':''}{t[detail.kind]} · {detail.startDate} — {detail.endDate} {detail.startTime} {detail.endTime&&'— '+detail.endTime}</Typography><RequestStatus row={detail} t={t}/><Typography>{detail.requestedMinutes!=null?`${t.requested}: ${detail.requestedMinutes}`:`${t.days}: ${detail.days.reduce((n,d)=>n+d.portion,0)}`}{detail.approvedMinutes!=null?` · ${t.minutes}: ${detail.approvedMinutes}`:''}</Typography>
   {detail.kind==='SICK'&&<><Typography>{detail.policy?.medicalCertificate?.patientName} · {detail.policy?.medicalCertificate?.hospital} · {detail.policy?.medicalCertificate?.issuedDate}</Typography><DocumentEvidenceFiles orgId={orgId} purpose="SICK_LEAVE" title={t.certificate} attachmentOnly value={detail.files||[]} languageCode={languageCode}/></>}
   {detail.policy?.shortageRequested&&!detail.policy?.noApprovalRequired&&<Typography>{t.shortageApproval}</Typography>}
   {detail.payrollLocked&&<Alert severity="warning">{t.locked}</Alert>}
   <Typography>{t.drafter}: {detail.drafter.name} · {detail.createdAt?.slice(0,10)}</Typography>
   {detail.policy?.operation==='UPDATE'&&detail.policy.sourceSnapshot&&<Typography data-leave-change color="error.main">{t.UPDATE}: {t[detail.policy.sourceSnapshot.kind]} · {detail.policy.sourceSnapshot.startDate} — {detail.policy.sourceSnapshot.endDate} → {t[detail.kind]} · {detail.startDate} — {detail.endDate}</Typography>}
   {(detail.adminOnly||detail.approvalBlocked)&&<Typography variant="body2" color="text.secondary">{t.adminOnly}</Typography>}
   {detail.policy?.lateApplication&&<Typography data-leave-late-warning color="warning.main">{t.lateWarning}</Typography>}
   {detail.reason&&<Typography>{detail.reason}</Typography>}<ApprovalTranslations displayedTexts={[detail.reason]} kind="WORK_TIME" id={detail.id} sourceVersion={detail} languageCode={languageCode}/><ApprovalStageFlow drafter={detail.drafter} stages={leaveApprovalStages(detail)} languageCode={languageCode} readOnly/>
   {detail.decisions.map(d=><Typography key={d.id}>{detail.steps.find(s=>s.position===d.position)?.employee.name} · {t[d.decision]} · {d.createdAt.slice(0,10)} {d.reason}</Typography>)}
   {detail.canDecide&&detail.kind==='SICK'&&!detail.cancelsRequestId&&detail.decisions.length===detail.steps.length-1&&<FormControlLabel label={t.certificateReview} control={<Checkbox checked={certificateReviewed} disabled={busy} onChange={(_,checked)=>setCertificateReviewed(checked)}/>}/>}
   {detail.canDecide&&<><TextField label={t.reason} multiline value={decisionReason} onChange={e=>setDecisionReason(e.target.value)} disabled={busy} inputProps={{maxLength:1000}}/>{detail.requestedMinutes!=null&&!detail.cancelsRequestId&&detail.decisions.length===detail.steps.length-1&&<NumericTextField required type="number" label={t.minutes} value={minutes} onChange={e=>setMinutes(e.target.value)} disabled={busy} inputProps={{min:1,max:detail.requestedMinutes}}/>}</>}
  </>}</Stack></DialogContent><DialogActions><Button disabled={busy} onClick={()=>{setDetailId(null);setError('');}}>{t.close}</Button>{detail?.canWithdraw&&<Button onClick={()=>decide('WITHDRAWN')} disabled={busy}>{t.withdraw}</Button>}{detail?.canEdit&&<Button onClick={()=>begin(detail,'UPDATE')} disabled={busy}>{t.edit}</Button>}{detail?.canCancel&&<Button color="error" onClick={()=>begin(detail,'DELETE')} disabled={busy}>{t.delete}</Button>}{detail?.canDecide&&<><Button color="error" disabled={busy||!decisionReason.trim()} onClick={()=>decide('REJECTED')}>{t.reject}</Button><SaveButton loading={busy} disabled={detail.approvalBlocked||detail.kind==='SICK'&&!detail.cancelsRequestId&&detail.decisions.length===detail.steps.length-1&&!certificateReviewed} onClick={()=>decide('APPROVED')}>{t.approve}</SaveButton></>}</DialogActions></Dialog>

 </Container>;
}
function RequestStatus({row,t}){return <StatusLabel tone={{APPROVED:'green',REJECTED:'red',PENDING:'blue',CANCELLED:'gray',WITHDRAWN:'gray'}[row.status]} label={t[row.status]+(row.status==='PENDING'&&row.decisions.length?' '+row.decisions.length+'/'+row.steps.length:'')}/>;}
function LeaveRequestApprovalSummary({catalog,languageCode}){
 const labels=approvalBandText[languageCode]||approvalBandText.en,ids=catalog?.policy.approverIds||[];
 const cells=[{key:'drafter',label:labels.drafter,name:catalog?.actor?.name||'—',status:'drafter'},...ids.map((id,index)=>({key:String(index),label:index===ids.length-1?labels.final:`${labels.middle} ${index+1}`,name:catalog?.approvers?.find(person=>person.id===id)?.name||'—',status:'unconfirmed'}))];
 return <Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap" gap={1}>
  <Box sx={{maxWidth:'100%',overflowX:'auto',width:ids.length?undefined:'100%'}}><Box sx={{minWidth:ids.length?cells.length*120:0,width:ids.length?undefined:'100%'}}><ApprovalLineSummary cells={cells} languageCode={languageCode} noApproval={!ids.length} readOnly testId="leave-request-approval-summary"/></Box></Box>
 </Stack>;
}
