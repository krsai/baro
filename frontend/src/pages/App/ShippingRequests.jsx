import {useRequestScopeContext} from '../../context/RequestScopeContext';
import {shippingOperationText} from '../../constants/shippingOperations';
import {deletionErrorMessage} from '../../constants/deletionPolicy';
import {TableActionsCell,TableActionsHeader} from '../../components/TableActions';
import {RecordInteractionScope, RecordRow, RecordText} from '../../components/RecordInteraction';

import {formatPageTitle} from '../../utils/pageNaming.mjs';
import Dialog from '../../components/AppDialog';
import {shippingModeKey,shippingModeLabel,shippingRequestDate} from '../../utils/shippingPresentation';
import {shippingEditorText} from '../../constants/shippingEditor';
import {freightJobEditorText} from '../../constants/freightJobEditor';
import FreightJobEditor,{FreightJobDetails} from '../../components/FreightJobEditor';
import {usePageDialogs} from '../../components/PageDialogProvider';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Button, DialogActions, DialogContent, DialogTitle, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableSortLabel, Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import AppPageContainer from '../../components/AppPageContainer';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import useShippingRefresh from '../../hooks/useShippingRefresh';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {shippingText,shippingStatusTone} from '../../constants/shippingRequests';
import TableStatusRow from '../../components/TableStatusRow';
import StatusLabel from '../../components/StatusLabel';
import {freightText} from '../../constants/freight';
import FreightJobs from './FreightJobs';
import {freightDocumentHtml,printFreightDocument,downloadFreightOriginal} from '../../utils/freightPrint';
export default function ShippingRequests(){const {activeOrgId,activeOrgType}=useAuth();return activeOrgType==='SERVICE'?<FreightJobs/>:<CustomerRequests key={activeOrgId} orgId={activeOrgId}/>;}
function CustomerRequests({orgId}){
 const dialogs=usePageDialogs();
 const [detailDirty,setDetailDirty]=useState(false),[requestEditing,setRequestEditing]=useState(false),[requestState,setRequestState]=useState({dirty:false,saving:false,uncertain:false});
 const {languageCode}=useLanguage(),op=shippingOperationText[languageCode]||shippingOperationText.en,t={...(freightJobEditorText[languageCode]||freightJobEditorText.en),...(shippingEditorText[languageCode]||shippingEditorText.en),...(freightText[languageCode]||freightText.en),...(shippingText[languageCode]||shippingText.en)},{showNotification}=useAppActions();
 const {active}=useRequestScopeContext(),[routeParams,setParams]=useSearchParams(),paramsRef=useRef(routeParams);if(active)paramsRef.current=routeParams;
 const id=paramsRef.current.get('id'),lock=useRef(false),[rows,setRows]=useState([]),[loading,setLoading]=useState(true),[modeSort,setModeSort]=useState(null),[detail,setDetail]=useState(null),[options,setOptions]=useState({customers:[],forwarders:[],self:null}),[form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const openForm=value=>setForm(value);
 const [document,setDocument]=useState(null);
 const api=useCallback((path='',body)=>requestJSON('/shipping-requests'+path+buildQueryString({orgId}),{skipCache:true,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),[orgId]);
 useEffect(()=>{setRequestEditing(false);setDetailDirty(false);setRequestState({dirty:false,saving:false,uncertain:false});},[id]);
 useEffect(()=>{if(!active||requestEditing&&(detailDirty||requestState.saving||requestState.uncertain))return;let live=true;setDetail(current=>current?.id===id?current:null);setLoading(true);setError('');Promise.all([api(),api('/options'),id?api('/'+encodeURIComponent(id)):Promise.resolve(null)]).then(([list,o,value])=>{if(live){setRows(list);setOptions(o);setDetail(value);}}).catch(()=>live&&setError(t.failed)).finally(()=>live&&setLoading(false));return()=>{live=false;};},[api,id,reload,active]);
 useShippingRefresh({orgId,blocked:!!form||busy||detailDirty||requestState.saving||requestState.uncertain,onRefresh:()=>setReload(v=>v+1)});
 const act=async value=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const form={...value};const requestData={...form.data};for(const role of ['shipper','consignee','notify'])if(form.data[role+'Party'])requestData[role]=['name','address','contactName','phone','email'].map(key=>form.data[role+'Party'][key]).filter(Boolean).join('\n');form.data=requestData;const result=await api(form.id?'/'+form.id:'',form.id?{action:'EDIT',version:form.version,mode:form.mode,data:form.data}:{clientKey:form.clientKey,forwarderOrgId:form.forwarderOrgId,mode:form.mode,data:form.data});if(!alive.current)return;setForm(null);setRequestEditing(false);setDetailDirty(false);setRequestState({dirty:false,saving:false,uncertain:false});setParams({id:result.id});setReload(v=>v+1);showNotification(t.saved,'success');return result;}catch(e){if(alive.current)setError(e.message==='SHIPPING_CUSTOMER_MAPPING_REQUIRED'?t.mapping:t.failed);throw e;}finally{lock.current=false;if(alive.current)setBusy(false);}};
 const editorValue=form=>{const self=options.self;const data={...form.data,customerRole:form.data.customerRole||'shipper'};for(const role of ['shipper','consignee','notify'])if(!data[role+'Party']&&data[role])data[role+'Party']={name:data[role].split('\n')[0],address:data[role].split('\n').slice(1).join('\n')};if(!form.id){data.shipperId=self?.id;data.shipperParty=self;data.customerRole='shipper';data.cargoSchemaVersion=1;data.outOfGauge=false;data.notifySameAsConsignee=true;}else if(data[data.customerRole+'Party']?.name===self?.name)data[data.customerRole+'Id']=self?.id;return {...form,customerId:self?.id,forwarderOrgId:form.forwarderOrgId||detail?.ownerOrgId,service:data.transportService||'GENERAL',data:{...data,customer:self,[data.customerRole+'Id']:self?.id}};};
 const visibleRows=modeSort?[...rows].sort((a,b)=>shippingModeKey(a)?.localeCompare(shippingModeKey(b))*(modeSort==='asc'?1:-1)||String(b.createdAt||'').localeCompare(String(a.createdAt||''))):rows;
 const remove=async row=>{
  if(lock.current||busy||!await dialogs.confirm(t.deleteUnusedConfirm))return;lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/shipping-requests/'+encodeURIComponent(row.id)+buildQueryString({orgId}),{method:'DELETE',body:JSON.stringify({version:row.version})});setRows(current=>current.filter(item=>item.id!==row.id));setReload(value=>value+1);showNotification(t.deleted,'success');}
  catch(e){setError(deletionErrorMessage(e,languageCode)||(e.message==='SHIPPING_DELETE_BLOCKED'?t.linkedBlocked:e.message==='SHIPPING_ACCESS_DENIED'?t.sourceOwnerOnly:t.failed));}finally{lock.current=false;setBusy(false);}
 };
 const closeRequest=async()=>{if(busy||requestState.saving||requestState.uncertain)return;if(detailDirty&&!await dialogs.confirm('',{purpose:'discard'}))return;setParams({});};
 const canEditRequest=detail?.receiptStatus==='PENDING'&&detail?.requestCreatedByOrgId===orgId;
 const requestSnapshot=detail?.current||detail?.request;
 return <AppPageContainer title={formatPageTitle(t.title,'list',languageCode)} titleActions={<Button variant="contained" disabled={busy||loading||!options.self} onClick={()=>{setError('');openForm({clientKey:crypto.randomUUID(),forwarderOrgId:null,mode:'SEA',data:{quantity:'0',unit:'PKG',weightKg:'0',cbm:'0',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}});}}>{t.new}</Button>}>
 <Stack spacing={2}>{error&&!form&&<Alert severity="error">{error}</Alert>}
 <Paper variant="outlined" sx={{width:'100%',minWidth:0,overflow:'hidden',borderRadius:2}}><TableContainer><Table data-table-kind="records" size="small"><TableHead><TableRow>{['receipt','srDate','number','mode','forwarder','actions'].map(key=><TableActionsHeader languageCode={languageCode} when={key==='actions'} key={key} data-table-actions={key==='actions'?'':undefined} sortDirection={key==='mode'?modeSort||false:false}>{key==='mode'?<TableSortLabel active={!!modeSort} direction={modeSort||'asc'} onClick={()=>setModeSort(value=>value==='asc'?'desc':'asc')}>{t.mode}</TableSortLabel>:t[key]}</TableActionsHeader>)}</TableRow></TableHead><RecordInteractionScope>{visibleRows.map(row=><RecordRow openPresentation="modal" openLabel={op.viewSr} hover key={row.id} data-shipping-row={row.id} data-cancelled={row.receiptStatus==='CANCELLED'}  sx={{cursor:loading?'wait':'pointer'}} recordKey={row.id} onOpen={()=>setParams({id:row.id})} disabled={loading||busy} ><TableCell><StatusLabel label={t[row.receiptStatus]} tone={shippingStatusTone(row.receiptStatus)}/>{row.scopeChanged&&<Typography variant="caption" color="primary.main" display="block">{(shippingOperationText[languageCode]||shippingOperationText.en).scopeUpdated}</Typography>}</TableCell><TableCell sx={{whiteSpace:'nowrap'}}>{shippingRequestDate(row)}</TableCell><TableCell><RecordText  >{row.number}</RecordText></TableCell><TableCell sx={{whiteSpace:'nowrap'}}>{shippingModeLabel(row,languageCode)}</TableCell><TableCell>{row.company}</TableCell><TableActionsCell languageCode={languageCode} data-table-actions onKeyDown={event=>event.stopPropagation()}>{<Button data-row-action="delete" color="error" disabled={busy||loading||row.requestCreatedByOrgId!==orgId} onClick={()=>remove(row)}>{t.deleteUnused}</Button>}</TableActionsCell></RecordRow>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={6} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={()=>setReload(n=>n+1)}/>}</RecordInteractionScope></Table></TableContainer></Paper>
 <Dialog data-testid="customer-shipping-request-dialog" open={Boolean(id)} fullWidth maxWidth="lg" onClose={closeRequest}>
  <DialogTitle>{op.viewSr}{detail?' \u00b7 '+detail.number:''}</DialogTitle>
  <DialogContent dividers>
   {loading||error&&!requestEditing?<Table data-table-kind="summary"><TableBody><TableStatusRow colSpan={1} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={()=>setReload(v=>v+1)}/></TableBody></Table>:detail&&requestSnapshot?<>
    {requestEditing&&canEditRequest?<FreightJobEditor key={id} embedded customerMode orgId={orgId} saveError={error} t={t} options={{...options,customers:[options.self,...options.customers]}} name={row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||''} initial={editorValue({...detail.request,id:detail.id,version:detail.version})} busy={busy} onDirtyChange={setDetailDirty} onStateChange={setRequestState} onClose={closeRequest} onSave={act}/>:<FreightJobDetails job={{...detail,...requestSnapshot,data:requestSnapshot.data}}/>}
    {detail?.documents?.map(doc=><Button key={doc.id} sx={{alignSelf:'flex-start'}} onClick={()=>{if(!downloadFreightOriginal(doc.snapshot))setDocument(doc.snapshot);}}>{doc.snapshot.number}</Button>)}
   </>:<Typography>{op.srUnavailable}</Typography>}
  </DialogContent>
  <DialogActions><Button disabled={busy||requestState.saving||requestState.uncertain} onClick={closeRequest}>{t.close}</Button>{canEditRequest&&!requestEditing&&!loading&&!error&&<Button variant="contained" disabled={busy} onClick={()=>setRequestEditing(true)}>{op.editSr}</Button>}</DialogActions>
 </Dialog>
 </Stack>
 <Dialog open={!!document} fullWidth maxWidth="lg" onClose={()=>setDocument(null)}><DialogTitle>{document?.number}</DialogTitle><DialogContent>{document&&<iframe title={document.number} sandbox="" srcDoc={freightDocumentHtml(document,t)} style={{width:'100%',height:620,border:0}}/>}</DialogContent><DialogActions><Button onClick={()=>setDocument(null)}>{t.close}</Button><Button onClick={()=>printFreightDocument(document,t)}>{t.print}</Button></DialogActions></Dialog>
 {form&&<FreightJobEditor key={form.id||form.clientKey} orgId={orgId} customerMode saveError={error} t={t} options={{...options,customers:[...(options.self?[options.self]:[]),...options.customers]}} name={row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||''} initial={editorValue(form)} busy={busy} onClose={()=>setForm(null)} onSave={act}/>}

 </AppPageContainer>;
}
