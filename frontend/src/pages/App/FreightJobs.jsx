import useDocumentVisible from '../../hooks/useDocumentVisible';
import useSearchDelay from '../../hooks/useSearchDelay';
import {isExportHouse,isImportHouse} from '../../utils/shippingTradeDirection.mjs';
import ShippingBillCreationDialog from '../../components/ShippingBillCreationDialog';
import ShippingDocumentChecklist from '../../components/ShippingDocumentChecklist';
import {explainUserNotice} from '../../utils/userNotice';
import ChangeApprovalDialog from '../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../constants/changeApprovals';
import ShippingListPage from '../../components/ShippingListPage';
import {deletionErrorMessage} from '../../constants/deletionPolicy';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {shippingState} from '../../utils/shippingState.mjs';
import AppDialog from '../../components/AppDialog';
import PageActions from '../../components/PageActions';
import SaveButton from '../../components/SaveButton';
import ShippingWorkDocuments from '../../components/ShippingWorkDocuments';
import ShippingOperations from '../../components/ShippingOperations';
import {shippingOperationText} from '../../constants/shippingOperations';
import {documentNumberError} from '../../constants/documentNumber';
import ShippingBills from '../../components/ShippingBills';
import {shippingBillText} from '../../constants/shippingBills';
import ShippingJobCharges from '../../components/ShippingJobCharges';
import ShippingTradeDocuments from '../../components/ShippingTradeDocuments';
import ShippingWaybillSummary from '../../components/ShippingWaybillSummary';
import ShippingDocuments from '../../components/ShippingDocuments';


import {formatPageTitle} from '../../utils/pageNaming.mjs';
import {freightWorkflowText} from '../../constants/freightWorkflow';
import {shippingEditorText} from '../../constants/shippingEditor';
import {usePageDialogs} from '../../components/PageDialogProvider';
import {freightJobEditorText} from '../../constants/freightJobEditor';
import FreightJobEditor,{FreightJobDetails} from '../../components/FreightJobEditor';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useSearchParams,useParams,Navigate} from 'react-router-dom';
import {Box,Button,DialogTitle,DialogContent,DialogActions,Stack,Table,TableBody,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import useShippingRefresh from '../../hooks/useShippingRefresh';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {jobText} from '../../constants/freightJobs';
import {shippingText,shippingStatusTone} from '../../constants/shippingRequests';
import TableStatusRow from '../../components/TableStatusRow';
import StatusLabel from '../../components/StatusLabel';
export default function FreightJobs(){const {activeOrgId,activeOrgType}=useAuth(),{jobId}=useParams(),{active}=useRequestScopeContext();if(activeOrgType!=='SERVICE')return active?<Navigate to={jobId?'/shipping'+buildQueryString({id:jobId}):'/shipping'} replace/>:null;return <Jobs key={activeOrgId} orgId={activeOrgId}/>;}
function Jobs({orgId}){
 const dialogs=usePageDialogs();
 const {languageCode}=useLanguage(),t={...(jobText[languageCode]||jobText.en),...(shippingText[languageCode]||shippingText.en),assignee:(freightJobEditorText[languageCode]||freightJobEditorText.en).forwarderAssignee,plannedDate:(freightJobEditorText[languageCode]||freightJobEditorText.en).plannedDate},{showNotification,navigateToPath,openTab,closeTab}=useAppActions(),[routeParams,setParams]=useSearchParams(),{jobId}=useParams(),{active}=useRequestScopeContext();
 const paramsRef=useRef(routeParams);if(active)paramsRef.current=routeParams;const params=paramsRef.current,id=jobId||params.get('id');
 const searchDelay=useSearchDelay();
 const visible=useDocumentVisible();
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[total,setTotal]=useState(0),[offset,setOffset]=useState(0),[sort,setSort]=useState('createdAt'),[sortDirection,setSortDirection]=useState('desc'),[search,setSearch]=useState(''),[detail,setDetail]=useState(null),[options,setOptions]=useState({customers:[],employees:[]}),[edit,setEdit]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const mutationLock=useRef(false),currentJobId=useRef(id);currentJobId.current=id;
 const [srEditing,setSrEditing]=useState(false),[srWorkState,setSrWorkState]=useState({dirty:false,saving:false,uncertain:false});
 const closeSr=async()=>{if(srWorkState.saving||srWorkState.uncertain)return;if(srWorkState.dirty&&!await dialogs.confirm('',{purpose:'discard'}))return;setSrEditing(false);setSrId(null);};
 const [srId,setSrId]=useState(null),[srRecord,setSrRecord]=useState(null),[srLoading,setSrLoading]=useState(false),[srError,setSrError]=useState(false),[srRetry,setSrRetry]=useState(0);
 const [noticeSrErrorCause,setNoticeSrErrorCause]=useState(null);
 const op=shippingOperationText[languageCode]||shippingOperationText.en;
 const [workState,setWorkState]=useState({dirty:false,saving:false,uncertain:false});
 const [billSaveTarget,setBillSaveTarget]=useState(null);
 const [chargeSaveTarget,setChargeSaveTarget]=useState(null);
 const [billState,setBillState]=useState({busy:false,uncertain:false});
 const markBillState=useCallback(value=>setBillState(old=>old.busy===value.busy&&old.uncertain===value.uncertain?old:value),[]);
 const [chargeState,setChargeState]=useState({busy:false,uncertain:false});
 const markChargeState=useCallback(value=>setChargeState(old=>old.busy===value.busy&&old.uncertain===value.uncertain?old:value),[]);
 const markWorkState=useCallback(value=>setWorkState(old=>old.dirty===value.dirty&&old.saving===value.saving&&old.uncertain===value.uncertain?old:value),[]);

 const w=freightWorkflowText[languageCode]||freightWorkflowText.en,billLabels=shippingBillText[languageCode]||shippingBillText.en,rawStage=params.get('stage'),stage=jobId?'bills':'basic',documentsOpen=!!jobId&&rawStage==='documents';
 const importHouse=isImportHouse(detail,options.forwarder?.country,'HOUSE');
 const billEditorOpen=documentsOpen&&!(importHouse&&params.get('newBill')==='HOUSE'&&!params.get('importId'))&&!!(params.get('billId')||params.get('newBill'));
 const [returnVersion,setReturnVersion]=useState(0);
 const [billCreation,setBillCreation]=useState(null),[billImportState,setBillImportState]=useState({busy:false,uncertain:false}),[documentRefresh,setDocumentRefresh]=useState(0);
 useEffect(()=>{setBillCreation(null);setBillImportState({busy:false,uncertain:false});setReviewState({busy:false,uncertain:false});},[id]);
 const [tradeLocked,setTradeLocked]=useState(false);
 const [reviewState,setReviewState]=useState({busy:false,uncertain:false});
 const documentKind=params.get('documentKind')||'COMMERCIAL_INVOICE';
 const [documentPanel,setDocumentPanel]=useState(null);
 const [billViewRequest,setBillViewRequest]=useState(null),[importSource,setImportSource]=useState(null);
 const billSourceImports=importSource?.id===id&&importSource?.orgId===orgId?importSource.rows:[];
 const setBillSourceImports=useCallback(next=>setImportSource(old=>({
  orgId,id,rows:typeof next==='function'?next(old?.id===id&&old?.orgId===orgId?old.rows:[]):next
 })),[orgId,id]);
 const [billConnectionsTarget,setBillConnectionsTarget]=useState(null);
 const retiredBillSessions=useRef(new Set()),billSessions=useRef(new Map()),billRoutes=useRef(new Map()),billSessionDirty=useRef(new Map()),billSessionState=useRef(new Map());
 const billRoute=Object.fromEntries(params),billSessionKey=billEditorOpen?[id,params.get('billId')||'new',params.get('newBill')||'',params.get('masterId')||'',params.get('partyMode')||'',params.get('createHouse')||'',params.get('importId')||''].join(':'):null;

 const chargesOpen=!!jobId&&rawStage==='charges',chargeVisits=useRef(new Set());
 if(chargesOpen)chargeVisits.current.add(id);
 const [source,setSource]=useState(''),[status,setStatus]=useState('');
 const documentLabel=detail?.data.documentSetup?.documentType?w[detail.data.documentSetup.documentType]:null;
 if(documentLabel&&detail.data.documentSetup.documentType!=='BILL_OF_LADING')Object.assign(t,{bills:w.bills,MASTER:'Master '+documentLabel,HOUSE:'House '+documentLabel,billNumber:documentLabel+' #'});
 const [dirtyAreas,setDirtyAreas]=useState({basic:false,documents:false,trade:false,charges:false,copies:false,masterLink:false});
 const canEditSr=srRecord?.receiptStatus==='ACCEPTED'&&srRecord.status!=='CANCELLED'&&(srRecord.requestCreatedByOrgId??srRecord.orgId)===orgId;
 const workflowDirty=Object.values(dirtyAreas).some(Boolean)||billImportState.busy||billImportState.uncertain||reviewState.busy||reviewState.uncertain;
 const markMasterLink=useCallback(value=>setDirtyAreas(old=>old.masterLink===value?old:{...old,masterLink:value}),[]);
 const markBasic=useCallback(value=>setDirtyAreas(old=>old.basic===value?old:{...old,basic:value}),[]);
 const markDocuments=useCallback(value=>setDirtyAreas(old=>old.documents===value?old:{...old,documents:value}),[]);
 const markTrade=useCallback(value=>setDirtyAreas(old=>old.trade===value?old:{...old,trade:value}),[]);
 const markCopies=useCallback(value=>setDirtyAreas(old=>old.copies===value?old:{...old,copies:value}),[]);
 const markCharges=useCallback(value=>setDirtyAreas(old=>old.charges===value?old:{...old,charges:value}),[]);
 const returnToDetail=async()=>{
  if(tradeLocked)return false;
  if(busy||billImportState.busy||billImportState.uncertain||reviewState.busy||reviewState.uncertain||billState.busy||billState.uncertain||chargeState.busy||chargeState.uncertain||dirtyAreas.masterLink)return false;
  if((dirtyAreas.trade||dirtyAreas.copies)&&!await dialogs.confirm('',{purpose:'discard'}))return false;
  setReturnVersion(value=>value+1);
  if(documentsOpen||rawStage==='charges')setParams({});
  return true;
 };
 const selectBillPanel=async kind=>{if(busy||billImportState.busy||billImportState.uncertain||reviewState.busy||reviewState.uncertain||billState.busy||billState.uncertain||chargeState.busy||chargeState.uncertain)return false;const route=billRoutes.current.get(id+':'+kind),session=[...billSessions.current.entries()].find(([,value])=>value.jobId===id&&value.kind===kind);setParams(route&&(route.newBill||session&&billSessionDirty.current.get(session[0]))?route:{});return true;};
 const beginBill=(kind,masterId,mode)=>{
  if(mode!=='AI'&&isExportHouse(detail,options.forwarder?.country,kind)){
   return changeStage('documents',null,kind,masterId);
  }
  setBillCreation({kind,masterId,mode});
 };
 const changeStage=async (value,billId,newBill,masterId,creation)=>{if(busy||billImportState.busy||billImportState.uncertain||reviewState.busy||reviewState.uncertain||billState.busy||billState.uncertain||chargeState.busy||chargeState.uncertain)return;if((dirtyAreas.trade||dirtyAreas.copies)&&!await dialogs.confirm('',{purpose:'discard'}))return;if(newBill&&[...billSessions.current.values()].some(session=>session.jobId===id&&session.route.newBill))return;if(newBill)retiredBillSessions.current.delete([id,'new',newBill,masterId||'',creation?.partyMode||'',creation?.createHouse?'1':'',creation?.importId||''].join(':'));setParams({...(!jobId?{id}:{}),...(value!=='basic'?{stage:value}:{}),...(billId?{billId}:{}),...(newBill?{newBill}:{}),...(masterId?{masterId}:{}),...(creation?.partyMode?{partyMode:creation.partyMode}:{}),...(creation?.createHouse?{createHouse:'1'}:{}),...(creation?.write?{write:'1'}:{}),...(creation?.documentKind?{documentKind:creation.documentKind}:{}),...(creation?.importId?{importId:creation.importId}:{})});};
 for(const [key,session] of billSessions.current)if(key!==billSessionKey&&!session.route.newBill&&!billSessionDirty.current.get(key)&&!billSessionState.current.get(key)?.busy&&!billSessionState.current.get(key)?.uncertain)billSessions.current.delete(key);
 if(billEditorOpen&&detail?.id===id&&!retiredBillSessions.current.has(billSessionKey)){
  const kind=params.get('newBill')||detail.bills.find(row=>row.id===params.get('billId'))?.kind;
  if(!billSessions.current.has(billSessionKey))billSessions.current.set(billSessionKey,{jobId:id,route:billRoute,kind,
   onDirty:value=>{billSessionDirty.current.set(billSessionKey,value);markDocuments([...billSessionDirty.current.values()].some(Boolean));},
   onState:value=>{billSessionState.current.set(billSessionKey,value);markBillState({busy:[...billSessionState.current.values()].some(item=>item.busy),uncertain:[...billSessionState.current.values()].some(item=>item.uncertain)});}});
  billRoutes.current.set(id+':'+kind,billRoute);
 }
 const finishBillSession=(sessionKey,kind)=>{if(!billSessions.current.get(sessionKey)?.route.newBill)return;retiredBillSessions.current.add(sessionKey);billSessions.current.delete(sessionKey);billRoutes.current.delete(id+':'+kind);billSessionDirty.current.delete(sessionKey);billSessionState.current.delete(sessionKey);};
 useEffect(()=>{if(active&&detail?.receiptStatus==='PENDING'&&stage!=='basic')setParams({...(!jobId?{id}:{}),stage:'basic'});},[active,id,stage,detail?.receiptStatus]);
 useEffect(()=>{if(active&&id&&detail?.id===id&&['ACCEPTED','REJECTED'].includes(detail?.receiptStatus)&&!jobId)continueRequest();},[active,id,jobId,detail?.receiptStatus]);
 const requestOpen=!!id&&stage==='basic'&&detail?.receiptStatus==='PENDING';
 const openDetailTab=value=>{if(!jobId){paramsRef.current=new URLSearchParams();setDetail(null);setParams({},{replace:true});openTab?.({id:'/shipping',path:'/shipping',label:formatPageTitle(t.title,'list',languageCode)},{updateOnly:true});}navigateToPath('/shipping/'+encodeURIComponent(value));};
 const continueRequest=()=>{if(jobId){setParams({stage:'bills'});return;}openDetailTab(id);};
 const form=params.get('form');
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const api=useCallback((path='',method='GET',body,query={})=>requestJSON('/freight/transport-jobs'+path+buildQueryString({orgId,...query}),{method,skipCache:true,...(body?{body:JSON.stringify(body)}:{})}),[orgId]);
 useEffect(()=>{let live=true;setSrEditing(false);setSrWorkState({dirty:false,saving:false,uncertain:false});setSrRecord(null);(setNoticeSrErrorCause(null), setSrError(false));setSrLoading(Boolean(srId));if(srId)api('/'+encodeURIComponent(srId)).then(row=>{if(live)setSrRecord(row);}).catch((noticeFailure)=>{if(live)(setNoticeSrErrorCause(noticeFailure), setSrError(true));}).finally(()=>{if(live)setSrLoading(false);});return()=>{live=false;};},[api,srId,srRetry]);
 const message=e=>deletionErrorMessage(e,languageCode)||documentNumberError(e.message,languageCode)||(e.message==='SHIPPING_CONFIRMED_STOPS_OUTSIDE_SCOPE'?(shippingEditorText[languageCode]||shippingEditorText.en).confirmedStopsOutside:['SHIPPING_REJECT_BLOCKED','SHIPPING_DELETE_BLOCKED'].includes(e.message)?t.linkedBlocked:e.message==='SHIPPING_ACCESS_DENIED'?t.sourceOwnerOnly:e.message==='SHIPPING_DC_SCOPE'?billLabels.dcScope:e.message==='FREIGHT_COMPOSITION_HAS_BILLS'?billLabels.compositionBlocked:e.message==='FREIGHT_MASTER_HAS_HOUSES'?t.hasHouses:e.message==='FREIGHT_MASTER_SCOPE'?t.scope:e.message==='FREIGHT_CHANGED'?t.conflict:t.failed);
 useWorkspaceRefreshOnEvent({orgId,topics:['organization-profile'],isActive:active,isBlocked:busy||billState.busy||billState.uncertain,onRefresh:async()=>{const next=await api('/options');if(alive.current)setOptions(old=>({...old,forwarder:next.forwarder,billBranding:next.billBranding}));}});
 useEffect(()=>{let live=true;Promise.all([requestJSON('/freight/options'+buildQueryString({orgId}),{skipCache:true}),api('/options')]).then(([customers,value])=>live&&setOptions({customers,employees:value.employees,forwarder:value.forwarder,billBranding:value.billBranding,currencies:value.currencies||[]})).catch(e=>live&&setError(explainUserNotice(e, message(e), languageCode)));return()=>{live=false;};},[api,reload,form]);
 const listVisible=!id||stage==='basic';
 const [detailLoading,setDetailLoading]=useState(!!id);
 useEffect(()=>{if(!listVisible)return;let live=true;setError('');setLoading(true);const timer=setTimeout(()=>{api('', 'GET',null,{search,offset,sort,sortDirection,source,status}).then(value=>{if(live){setRows(value.rows);setTotal(value.total);}}).catch(e=>live&&setError(explainUserNotice(e, message(e), languageCode))).finally(()=>live&&setLoading(false));},searchDelay(search,150));return()=>{live=false;clearTimeout(timer);};},[api,listVisible,search,offset,sort,sortDirection,source,status,reload]);
 useEffect(()=>{let live=true;setError('');setDetail(current=>id&&current?.id===id?current:null);setDetailLoading(!!id);if(id)api('/'+id).then(value=>{if(live)setDetail(value);}).catch(e=>live&&setError(explainUserNotice(e, message(e), languageCode))).finally(()=>live&&setDetailLoading(false));return()=>{live=false;};},[api,id,reload]);
 const go=value=>{if(value&&['ACCEPTED','REJECTED'].includes(rows.find(row=>row.id===value)?.receiptStatus)){openDetailTab(value);return;}if(jobId&&!value){navigateToPath('/shipping');return;}setParams(value?{id:value}:{});};
 useShippingRefresh({orgId,blocked:!!srId||!!edit||!!id&&stage==='basic'||busy||workflowDirty,onRefresh:()=>setReload(value=>value+1)});
 useEffect(()=>{if(params.get('form')==='new')setEdit(current=>current&&!current.id?current:{clientKey:crypto.randomUUID(),mode:'SEA',service:'GENERAL',customerId:null,data:{shipmentType:'FCL',jobType:'OTHER'}});else if(params.get('form')==='edit'&&detail)setParams({id:detail.id});},[params,detail]);

 const mutate=async (work,reportError=true)=>{if(mutationLock.current)return;mutationLock.current=true;setBusy(true);setError('');try{await work();if(alive.current)setReload(value=>value+1);}catch(e){if(reportError)setError(explainUserNotice(e, message(e), languageCode));throw e;}finally{mutationLock.current=false;setBusy(false);}};
 const receive=async()=>{if(mutationLock.current||workflowDirty||!options.forwarder)return;try{if(detail.receiptStatus==='PENDING')await mutate(async()=>{const saved=await requestJSON('/shipping-requests/'+id+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({action:'ACCEPT',version:detail.version})});setDetail(current=>({...current,receiptStatus:'ACCEPTED',version:saved.version}));});continueRequest();}catch{}};
 const deletionApproval=useRef(null);
 const prepareApproval=value=>deletionApproval.current.prepare(value);
 const remove=async row=>{
  if(busy)return;
  try{await mutate(async()=>{const result=await deletionApproval.current.prepare({menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:row.id,version:row.version});if(result)showNotification((changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');});}catch{}
 };
 const name=row=>row?.isShippingGeneralCustomer?(shippingEditorText[languageCode]||shippingEditorText.en).generalCustomer:row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||'—';
 const editorProps={t,options,busy,name,orgId,prepareApproval,saveError:error,initial:edit,onClose:()=>{setEdit(null);go(id);},onSave:(value,approval)=>mutate(async()=>{if(!alive.current)return;setEdit(null);if(approval.status!=='APPROVED'){go(id);showNotification((changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');return;}const saved=approval.result;if(saved.receiptStatus==='ACCEPTED')openDetailTab(saved.id);else go(saved.id);showNotification(t.saved,'success');})};


 const list=(!id||stage==='basic')?{companyCountry:options.forwarder?.country,rows,total,offset,onOffset:setOffset,sort,sortDirection,onSortMode:()=>{setOffset(0);setSort('mode');setSortDirection(sort==='mode'&&sortDirection==='asc'?'desc':'asc');},search,source,status,onQuery:(key,value)=>{({search:setSearch,source:setSource,status:setStatus})[key](value);setOffset(0);},onReset:()=>{setSearch('');setSource('');setStatus('');setOffset(0);},loading,busy,error:!id&&error,onRetry:()=>setReload(n=>n+1),onOpen:go,onPreview:value=>{setSrRecord(null);(setNoticeSrErrorCause(null), setSrError(false));setSrLoading(true);setSrId(value);},onRemove:remove,canDelete:row=>(row.requestCreatedByOrgId??row.orgId)===orgId,name}:null;
 return <ShippingListPage languageCode={languageCode} list={list} stickyFooter title={id&&stage!=='basic'?op.title:formatPageTitle(t.title,'list',languageCode)} context={detail&&stage!=='basic'&&<Stack component="span" direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center"><Typography component="span" fontWeight={700} sx={{userSelect:'text',cursor:'text'}}>{detail.number}</Typography><StatusLabel label={t[shippingState(detail,{request:stage==='basic'})]} tone={shippingStatusTone(shippingState(detail,{request:stage==='basic'}))}/></Stack>} titleActions={<Stack direction="row" spacing={1} sx={{minWidth:0,maxWidth:'100%'}}>{(!id||stage==='basic')&&<Button variant="contained" disabled={!options.forwarder||!!id} onClick={()=>setParams({form:'new'})}>{t.new}</Button>}{detail&&stage==='bills'&&!chargesOpen&&!documentsOpen&&!billEditorOpen&&<SaveButton type="submit" form={'shipping-operation-'+id} loading={workState.saving} disabled={busy||detail.receiptStatus!=='ACCEPTED'||dirtyAreas.masterLink||detail.status==='CANCELLED'||!workState.dirty&&!workState.uncertain}>{workState.uncertain?op.retry:op.save}</SaveButton>} {detail&&chargesOpen&&<Box data-charge-save-actions ref={setChargeSaveTarget}/>} {detail&&billEditorOpen&&<Box data-bl-save-actions ref={setBillSaveTarget}/>}</Stack>}><ChangeApprovalDialog ref={deletionApproval} orgId={orgId} languageCode={languageCode}/><Stack spacing={2}>
 {error&&<Alert severity="error">{error}</Alert>}
 {id&&!detail&&<AppDialog open fullWidth maxWidth="lg" onClose={()=>go(null)}><DialogTitle>{billLabels.requestTitle}</DialogTitle><DialogContent><Table data-table-kind="summary"><TableBody><TableStatusRow colSpan={1} languageCode={languageCode} loading={detailLoading} error={Boolean(error)} onRetry={()=>setReload(n=>n+1)}/></TableBody></Table></DialogContent></AppDialog>}
 {id&&stage!=='basic'&&detail&&<>

 <Stack spacing={2} data-shipping-workspace>
 {billCreation&&<ShippingBillCreationDialog key={id+':'+billCreation.kind+':'+(billCreation.masterId||'')} jobId={id} orgId={orgId} kind={billCreation.kind} uploadOnly={importHouse&&billCreation.kind==='HOUSE'} initialMode={billCreation.mode} masterId={billCreation.masterId} languageCode={languageCode} disabled={busy||billState.busy||billState.uncertain} onStateChange={setBillImportState} onClose={()=>{if(!billImportState.busy&&!billImportState.uncertain){setBillCreation(null);setBillImportState({busy:false,uncertain:false});}}} onManual={extracted=>{const value=billCreation;setBillCreation(null);void changeStage('documents',null,value.kind,value.masterId,extracted?.data?.sourceImportId?{importId:extracted.data.sourceImportId}:undefined);}} onUploaded={()=>{setBillCreation(null);setBillImportState({busy:false,uncertain:false});}} onChanged={()=>{setDocumentRefresh(value=>value+1);setReload(value=>value+1);}} onRegistered={async billId=>{try{const latest=await api('/'+id);if(currentJobId.current!==id)return;setDetail(latest);await changeStage('documents',billId);}catch(e){if(currentJobId.current===id)setError(explainUserNotice(e,message(e),languageCode));}}}/>}

 <ShippingWorkDocuments polling={active&&visible} sharedImports={stage==='bills'&&detail.status!=='CANCELLED'?billSourceImports:undefined} onImportsChange={setBillSourceImports} onCorrect={analysis=>changeStage('documents',null,analysis.kind,analysis.registration?.masterId,{importId:analysis.id})} viewRequest={billViewRequest} refreshKey={documentRefresh} connectionsTarget={billConnectionsTarget} key={id+':bill-tabs'} onPanelChange={setDocumentPanel} onSelectPanel={selectBillPanel} draftKinds={[...billSessions.current.values()].filter(session=>session.jobId===id&&session.route.newBill).map(session=>session.kind)} externalView={chargesOpen} editorKind={billEditorOpen?(params.get('newBill')||detail.bills.find(row=>row.id===params.get('billId'))?.kind):null} toolbar forwarder={options.forwarder} onReturnDetail={returnToDetail} returnVersion={returnVersion} job={detail} orgId={orgId} languageCode={languageCode} busy={busy||billImportState.busy||billImportState.uncertain||reviewState.busy||reviewState.uncertain||billState.busy||billState.uncertain||chargeState.busy||chargeState.uncertain} onDirtyChange={markMasterLink} onOpen={billId=>changeStage('documents',billId)} onCreate={beginBill} onChanged={()=>{setDocumentRefresh(n=>n+1);setReload(n=>n+1);}} actions={<><Button type="button" variant={chargesOpen?'contained':'outlined'} aria-current={chargesOpen?'page':undefined} disabled={busy||billState.busy||billState.uncertain||chargeState.busy||chargeState.uncertain||detail.receiptStatus!=='ACCEPTED'} onClick={()=>changeStage('charges')}>{op.arAp}</Button></>}/>
 {stage==='bills'&&<Box hidden={chargesOpen||Boolean(documentPanel)||billEditorOpen}><ShippingOperations reviewState={reviewState} billConnections={<Box ref={setBillConnectionsTarget}/>} documents={<ShippingDocumentChecklist polling={active&&visible} onImportsChange={setBillSourceImports} workDirty={workState.dirty||workState.saving||workState.uncertain} companyCountry={options.forwarder?.country} key={id} onStateChange={setReviewState} canCreateBills={!([...billSessions.current.values()].some(session=>session.jobId===id&&session.route.newBill))} job={detail} orgId={orgId} languageCode={languageCode} refreshKey={documentRefresh} disabled={busy||billImportState.busy||billImportState.uncertain||reviewState.busy||reviewState.uncertain||billState.busy||billState.uncertain||detail.receiptStatus!=='ACCEPTED'||detail.status==='CANCELLED'} onCreateBill={(kind,mode)=>beginBill(kind,null,mode)} onOpenBill={async kind=>{if(await selectBillPanel(kind)!==false){setParams({});setBillViewRequest({kind,token:Date.now()});}}} onManage={(kind,write)=>changeStage('documents',null,null,null,{documentKind:kind,write})} onChanged={()=>setReload(value=>value+1)}/>} onViewRequest={()=>setSrId(detail.id)} key={id+':work'} job={detail} employees={options.employees} forwarder={options.forwarder} customers={options.customers} languageCode={languageCode} busy={busy} formId={'shipping-operation-'+id} onDirtyChange={markBasic} onStateChange={markWorkState} onReload={async()=>{const latest=await api('/'+id);setDetail(latest);return latest;}} onSave={async value=>{let saved;await mutate(async()=>{saved=await api('/'+id+'/operation-details','PUT',value);setDetail(current=>({...current,...saved}));showNotification(op.saved,'success');},false);return saved;}}/></Box>}
 {detail.receiptStatus==='ACCEPTED'&&chargeVisits.current.has(id)&&<Box data-shipping-settlement-page hidden={!chargesOpen}><ShippingJobCharges key={id+':charges'} open={chargesOpen} saveActionsTarget={chargesOpen?chargeSaveTarget:null} initialChargeId={params.get('chargeId')} initialPurchaseId={params.get('purchaseReviewId')} onDirtyChange={markCharges} onStateChange={markChargeState} orgId={orgId} job={detail} languageCode={languageCode} onClose={returnToDetail}/></Box>}
 {[...billSessions.current.entries()].filter(([,session])=>session.jobId===id).map(([sessionKey,session])=><Box key={sessionKey} data-bl-editor-session={sessionKey} hidden={!billEditorOpen||sessionKey!==billSessionKey}><ShippingBills sourceImports={billSourceImports} onImportSelected={analysis=>{setParams({});setBillViewRequest({kind:analysis.kind,importId:analysis.id,token:Date.now()});}} initialImportId={session.route.importId} documentOnly saveActionsTarget={billEditorOpen&&sessionKey===billSessionKey?billSaveTarget:null} onBillSelected={row=>setParams({stage:'documents',billId:row.id})} onBillExcluded={row=>{
  const rest=detail.bills.filter(b=>b.id!==row.id),next=rest.find(b=>b.kind===row.kind);
  billSessions.current.delete(sessionKey);billRoutes.current.delete(id+':'+row.kind);
  billSessionDirty.current.delete(sessionKey);billSessionState.current.delete(sessionKey);
  setBillSourceImports(old=>old.filter(f=>f.registeredBillId!==row.id&&f.id!==row.data?.sourceImportId));
  setDetail(old=>old?.id===id?{...old,bills:rest}:old);
  setDocumentRefresh(n=>n+1);setBillViewRequest(null);
  if(!next)setReturnVersion(n=>n+1);
  setParams({...(!jobId?{id}:{}),...(next?{stage:'documents',billId:next.id}:{})});
 }} onBillSaved={row=>{finishBillSession(sessionKey,session.kind);setDetail(old=>({...old,bills:[...old.bills.filter(bill=>bill.id!==row.id),row]}));setParams({stage:'documents',billId:row.id});}} forwarder={options.forwarder} branding={options.billBranding} onBrandingSaved={value=>setOptions(old=>({...old,billBranding:{...old.billBranding,...value}}))} partyMode={session.route.partyMode} createHouseAfterMaster={!importHouse&&session.route.createHouse==='1'} onBeginHouse={(masterId,master)=>{finishBillSession(sessionKey,session.kind);setDetail(old=>({...old,bills:[...old.bills.filter(row=>row.id!==masterId),master]}));setParams({stage:'documents',newBill:'HOUSE',masterId});}} job={detail} initialBillId={session.route.billId} initialKind={session.route.newBill} initialMasterId={session.route.masterId} orgId={orgId} languageCode={languageCode} onDirtyChange={session.onDirty} onStateChange={session.onState} onChanged={()=>setReload(value=>value+1)}/></Box>)}

 <AppDialog open={documentsOpen&&!billEditorOpen} fullWidth maxWidth="xl" onClose={returnToDetail}><DialogTitle>{billEditorOpen?(detail.mode==='AIR'?'AWB':'B/L'):billLabels.documents}</DialogTitle><DialogContent dividers><Stack spacing={2}>


 {documentsOpen&&!billEditorOpen&&['COMMERCIAL_INVOICE','PACKING_LIST','AN','DO','POD','MANIFEST'].includes(documentKind)&&detail.receiptStatus==='ACCEPTED'&&detail.status!=='CANCELLED'&&<ShippingTradeDocuments onLockChange={setTradeLocked} forwarder={options.forwarder} autoWrite={params.get('write')==='1'} initialKind={documentKind} onChanged={()=>{setDocumentRefresh(value=>value+1);setReload(value=>value+1);}} key={orgId+':'+id+':trade:'+documentKind} job={detail} orgId={orgId} languageCode={languageCode} currencies={options.currencies||[]} onDirtyChange={markTrade}/>}
 {documentsOpen&&!billEditorOpen&&!['COMMERCIAL_INVOICE','PACKING_LIST','AN','DO','POD','MANIFEST'].includes(documentKind)&&<ShippingDocuments initialKind={documentKind} onChanged={()=>{setDocumentRefresh(value=>value+1);setReload(value=>value+1);}} key={id+':documents:'+documentKind} job={detail} orgId={orgId} languageCode={languageCode} busy={busy} t={t} onDirtyChange={markCopies}/>}

 </Stack></DialogContent><DialogActions><PageActions secondary={<Button disabled={tradeLocked||busy||billState.busy||billState.uncertain} onClick={returnToDetail}>{op.close}</Button>}/></DialogActions></AppDialog></Stack>
 </>}

 </Stack><AppDialog open={Boolean(srId)} fullWidth maxWidth="lg" onClose={closeSr}><DialogTitle>{op.viewSr}{srRecord?' \u00b7 '+srRecord.number:''}</DialogTitle><DialogContent dividers>{srEditing&&srRecord?<FreightJobEditor embedded t={t} options={options} initial={srRecord} name={name} orgId={orgId} prepareApproval={prepareApproval} busy={busy} onStateChange={setSrWorkState} title={op.editSr} onSave={async(value,approval)=>{if(approval.status!=='APPROVED'){setSrWorkState({dirty:false,saving:false,uncertain:false});setSrEditing(false);showNotification((changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');return srRecord;}const row=approval.result;setSrRecord(row);if(detail?.id===srId)setDetail(current=>({...current,...row}));setReload(v=>v+1);showNotification(op.saved,'success');return row;}}/>:srLoading||srError?<Table data-table-kind="summary"><TableBody><TableStatusRow errorCause={noticeSrErrorCause} colSpan={1} languageCode={languageCode} loading={srLoading} error={srError} onRetry={()=>setSrRetry(value=>value+1)}/></TableBody></Table>:srRecord?.requestSnapshot?.data?<FreightJobDetails companyCountry={options.forwarder?.country} onEditIncoterms={canEditSr?()=>setSrEditing(true):undefined} incotermsEditDisabled={busy||workflowDirty} workDetails={srRecord.data?.workDetails} actualMode={srRecord.mode} actualService={srRecord.service} job={{...srRecord,...srRecord.requestSnapshot,data:srRecord.requestSnapshot.data}}/>:srRecord&&<Table data-table-kind="summary"><TableBody><TableStatusRow colSpan={1} languageCode={languageCode} state="empty" message={op.srUnavailable}/></TableBody></Table>}</DialogContent><DialogActions><PageActions secondary={<Button disabled={srWorkState.saving||srWorkState.uncertain} onClick={closeSr}>{op.close}</Button>} primary={srEditing?undefined:canEditSr?<Button variant="contained" disabled={busy||workflowDirty} onClick={()=>setSrEditing(true)}>{op.editSr}</Button>:undefined}/></DialogActions></AppDialog>{detail&&requestOpen&&(options.forwarder?<FreightJobEditor key={id} t={t} options={options} busy={busy} name={name} orgId={orgId} prepareApproval={prepareApproval} saveError={error} initial={detail} onDirtyChange={markBasic} title={billLabels.requestTitle+' \u00b7 '+detail.number} actions={<Button variant="contained" disabled={busy||workflowDirty||detail.status==='CANCELLED'||!['PENDING','ACCEPTED'].includes(detail.receiptStatus)} onClick={receive}>{billLabels.receiveTransport}</Button>} onClose={()=>go(null)} onSave={async(value,approval)=>{let saved;await mutate(async()=>{if(approval.status!=='APPROVED'){saved=detail;markBasic(false);go(null);showNotification((changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');return;}saved=approval.result;setDetail(current=>({...current,...saved}));showNotification(t.saved,'success');});return saved;}}/>:<AppDialog open fullWidth maxWidth="lg" onClose={()=>go(null)}><DialogTitle>{billLabels.requestTitle}</DialogTitle><DialogContent><ShippingWaybillSummary job={detail} languageCode={languageCode} name={name}/></DialogContent><DialogActions><PageActions secondary={<Button onClick={()=>go(null)}>{t.cancel}</Button>}/></DialogActions></AppDialog>)}{edit&&options.forwarder&&<FreightJobEditor key={edit.id||edit.clientKey} {...editorProps}/>}</ShippingListPage>;
}
