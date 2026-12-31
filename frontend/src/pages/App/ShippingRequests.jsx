import {explainUserNotice} from '../../utils/userNotice';
import ChangeApprovalDialog from '../../components/ChangeApprovalDialog';
import {changeApprovalText} from '../../constants/changeApprovals';
import ShippingListPage from '../../components/ShippingListPage';
import {shippingState} from '../../utils/shippingState.mjs';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import {shippingOperationText} from '../../constants/shippingOperations';
import {deletionErrorMessage} from '../../constants/deletionPolicy';

import Dialog from '../../components/AppDialog';
import {shippingModeKey} from '../../utils/shippingPresentation';
import {shippingEditorText} from '../../constants/shippingEditor';
import {freightJobEditorText} from '../../constants/freightJobEditor';
import FreightJobEditor,{FreightJobDetails} from '../../components/FreightJobEditor';
import {usePageDialogs} from '../../components/PageDialogProvider';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Button, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import useShippingRefresh from '../../hooks/useShippingRefresh';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {shippingText} from '../../constants/shippingRequests';
import TableStatusRow from '../../components/TableStatusRow';
import {freightText} from '../../constants/freight';
import FreightJobs from './FreightJobs';
import {freightDocumentHtml,printFreightDocument,downloadFreightOriginal} from '../../utils/freightPrint';
export default function ShippingRequests(){const {activeOrgId,activeOrgType}=useAuth();return activeOrgType==='SERVICE'?<FreightJobs/>:<CustomerRequests key={activeOrgId} orgId={activeOrgId}/>;}
function CustomerRequests({orgId}){
 const dialogs=usePageDialogs();
 const [detailDirty,setDetailDirty]=useState(false),[requestEditing,setRequestEditing]=useState(false),[requestState,setRequestState]=useState({dirty:false,saving:false,uncertain:false});
 const {languageCode}=useLanguage(),op=shippingOperationText[languageCode]||shippingOperationText.en,t={...(freightJobEditorText[languageCode]||freightJobEditorText.en),...(shippingEditorText[languageCode]||shippingEditorText.en),...(freightText[languageCode]||freightText.en),...(shippingText[languageCode]||shippingText.en)},{showNotification}=useAppActions();
 const {active}=useRequestScopeContext(),[routeParams,setParams]=useSearchParams(),paramsRef=useRef(routeParams);if(active)paramsRef.current=routeParams;
 const id=paramsRef.current.get('id'),lock=useRef(false),[rows,setRows]=useState([]),[loading,setLoading]=useState(true),[modeSort,setModeSort]=useState(null),[search,setSearch]=useState(''),[source,setSource]=useState(''),[status,setStatus]=useState(''),[offset,setOffset]=useState(0),[detail,setDetail]=useState(null),[options,setOptions]=useState({customers:[],forwarders:[],self:null}),[form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const openForm=value=>setForm(value);
 const [document,setDocument]=useState(null);
 const api=useCallback((path='',body)=>requestJSON('/shipping-requests'+path+buildQueryString({orgId}),{skipCache:true,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),[orgId]);
 useEffect(()=>{setRequestEditing(false);setDetailDirty(false);setRequestState({dirty:false,saving:false,uncertain:false});},[id]);
 useEffect(()=>{if(!active||requestEditing&&(detailDirty||requestState.saving||requestState.uncertain))return;let live=true;setDetail(current=>current?.id===id?current:null);setLoading(true);setError('');Promise.all([api(),api('/options'),id?api('/'+encodeURIComponent(id)):Promise.resolve(null)]).then(([list,o,value])=>{if(live){setRows(list);setOptions(o);setDetail(value);}}).catch((noticeFailure)=>live&&setError(explainUserNotice(noticeFailure, t.failed, languageCode))).finally(()=>live&&setLoading(false));return()=>{live=false;};},[api,id,reload,active]);
 useShippingRefresh({orgId,blocked:!!form||busy||detailDirty||requestState.saving||requestState.uncertain,onRefresh:()=>setReload(v=>v+1)});
 const act=async(value,approval)=>{if(!alive.current)return;const result=approval.result;setForm(null);setRequestEditing(false);setDetailDirty(false);setRequestState({dirty:false,saving:false,uncertain:false});if(approval.status==='APPROVED')setParams({id:result.id});setReload(v=>v+1);showNotification(approval.status==='APPROVED'?t.saved:(changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');return approval.status==='APPROVED'?result:value.id?{...detail.request,id:detail.id,version:detail.version}:undefined;};
 const editorValue=form=>{const self=options.self;const data={...form.data,customerRole:form.data.customerRole||'shipper'};for(const role of ['shipper','consignee','notify'])if(!data[role+'Party']&&data[role])data[role+'Party']={name:data[role].split('\n')[0],address:data[role].split('\n').slice(1).join('\n')};if(!form.id){data.shipperId=self?.id;data.shipperParty=self;data.customerRole='shipper';data.cargoSchemaVersion=1;data.outOfGauge=false;data.notifySameAsConsignee=true;}else if(data[data.customerRole+'Party']?.name===self?.name)data[data.customerRole+'Id']=self?.id;return {...form,customerId:self?.id,forwarderOrgId:form.forwarderOrgId||detail?.ownerOrgId,service:data.transportService||'GENERAL',data:{...data,customer:self,[data.customerRole+'Id']:self?.id}};};
 const shipmentBatch=active&&paramsRef.current.get('shipmentBatch');
 useEffect(()=>{
  if(!shipmentBatch||!options.self||loading||form||busy||id)return;
  let current=true;
  requestJSON('/orders/shipment-batches'+buildQueryString({orgId,batch:shipmentBatch}),{skipCache:true}).then(([row])=>{
   if(!current)return;
   if(!row||row.batch!==shipmentBatch||row.cancelled||row.pending||row.used)throw Error();
   const pieces=row.orders.reduce((sum,item)=>sum+Number(item.qty),0);
   const marks=row.orders.map(item=>item.number+' ('+item.qty+' PCS)').join(', ');
   openForm({clientKey:shipmentBatch,forwarderOrgId:null,mode:'SEA',data:{plannedDate:row.day,cargo:'Garments - '+pieces+' PCS / '+marks,quantity:'0',unit:'PKG',weightKg:'0',cbm:'0',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}});
   setParams({},{replace:true});
  }).catch(()=>{if(current){setError(t.failed);setParams({},{replace:true});}});
  return()=>{current=false;};
 },[shipmentBatch,options.self,loading,form,busy,id,orgId]);
 const projectedRows=rows.map(row=>{const snapshot=row.current||row.request||{};return {...snapshot,...row,data:snapshot.data||{},mode:snapshot.mode,service:snapshot.data?.transportService||'GENERAL'};});
 const filteredRows=projectedRows.filter(row=>{
  if(source&&(row.requestCreatedByOrgId===row.ownerOrgId?'FORWARDER':'CUSTOMER')!==source)return false;
  if(status&&shippingState(row)!==status)return false;
  const haystack=[row.number,row.company,row.data.cargo,row.data.origin,row.data.destination,row.data.shipper,row.data.consignee,...['shipper','consignee','notify'].flatMap(role=>Object.values(row.data[role+'Party']||{}))].join(' ').toLocaleLowerCase();
  return !search.trim()||haystack.includes(search.trim().toLocaleLowerCase());
 });
 const sortedRows=modeSort?[...filteredRows].sort((a,b)=>shippingModeKey(a)?.localeCompare(shippingModeKey(b))*(modeSort==='asc'?1:-1)||String(b.createdAt||'').localeCompare(String(a.createdAt||''))):filteredRows;
 const safeOffset=Math.min(offset,Math.max(0,Math.ceil(sortedRows.length/50)-1)*50);
 const visibleRows=sortedRows.slice(safeOffset,safeOffset+50);
 const deletionApproval=useRef(null);
 const remove=async row=>{
  if(lock.current||busy)return;lock.current=true;setBusy(true);setError('');
  try{const result=await deletionApproval.current.prepare({menu:'SHIPPING',operation:'DELETE',sourceKind:'shipping',sourceId:row.id,version:row.version});if(result){setReload(value=>value+1);showNotification((changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');}}finally{lock.current=false;if(alive.current)setBusy(false);}
 };
 const closeRequest=async()=>{if(busy||requestState.saving||requestState.uncertain)return;if(detailDirty&&!await dialogs.confirm('',{purpose:'discard'}))return;setParams({});};
 const canEditRequest=detail?.receiptStatus==='PENDING'&&detail?.requestCreatedByOrgId===orgId;
 const requestSnapshot=detail?.current||detail?.request;
 const list={companyCountry:options.self?.country,rows:visibleRows,total:sortedRows.length,offset:safeOffset,onOffset:setOffset,sort:modeSort?'mode':'createdAt',sortDirection:modeSort||'desc',onSortMode:()=>{setModeSort(value=>value==='asc'?'desc':'asc');setOffset(0);},search,source,status,onQuery:(key,value)=>{({search:setSearch,source:setSource,status:setStatus})[key](value);setOffset(0);},onReset:()=>{setSearch('');setSource('');setStatus('');setOffset(0);},loading,busy,error,onRetry:()=>setReload(n=>n+1),onOpen:value=>setParams({id:value}),onRemove:remove,canDelete:row=>row.requestCreatedByOrgId===orgId,customerView:true};
 return <ShippingListPage languageCode={languageCode} list={list} titleActions={<Button variant="contained" disabled={busy||loading||!options.self} onClick={()=>{setError('');openForm({clientKey:crypto.randomUUID(),forwarderOrgId:null,mode:'SEA',data:{quantity:'0',unit:'PKG',weightKg:'0',cbm:'0',workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}});}}>{t.new}</Button>}>
 <ChangeApprovalDialog ref={deletionApproval} orgId={orgId} languageCode={languageCode}/>
 <Stack spacing={2}>{error&&!form&&<Alert severity="error">{error}</Alert>}
 <Dialog data-testid="customer-shipping-request-dialog" open={Boolean(id)} fullWidth maxWidth="lg" onClose={closeRequest}>
  <DialogTitle>{op.viewSr}{detail?' \u00b7 '+detail.number:''}</DialogTitle>
  <DialogContent dividers>
   {loading||error&&!requestEditing?<Table data-table-kind="summary"><TableBody><TableStatusRow colSpan={1} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={()=>setReload(v=>v+1)}/></TableBody></Table>:detail&&requestSnapshot?<>
    {requestEditing&&canEditRequest?<FreightJobEditor key={id} embedded customerMode orgId={orgId} prepareApproval={value=>deletionApproval.current.prepare(value)} saveError={error} t={t} options={{...options,customers:[options.self,...options.customers]}} name={row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||''} initial={editorValue({...detail.request,id:detail.id,version:detail.version})} busy={busy} onDirtyChange={setDetailDirty} onStateChange={setRequestState} onClose={closeRequest} onSave={act}/>:<FreightJobDetails companyCountry={options.self?.country} onEditIncoterms={canEditRequest?()=>setRequestEditing(true):undefined} incotermsEditDisabled={busy||requestState.saving||requestState.uncertain} job={{...detail,...requestSnapshot,data:requestSnapshot.data}}/>}
    {detail?.documents?.map(doc=><Button key={doc.id} sx={{alignSelf:'flex-start'}} onClick={()=>{if(!downloadFreightOriginal(doc.snapshot))setDocument(doc.snapshot);}}>{doc.snapshot.number}</Button>)}
   </>:<Typography>{op.srUnavailable}</Typography>}
  </DialogContent>
  <DialogActions><Button disabled={busy||requestState.saving||requestState.uncertain} onClick={closeRequest}>{t.close}</Button>{canEditRequest&&!requestEditing&&!loading&&!error&&<Button variant="contained" disabled={busy} onClick={()=>setRequestEditing(true)}>{op.editSr}</Button>}</DialogActions>
 </Dialog>
 </Stack>
 <Dialog open={!!document} fullWidth maxWidth="lg" onClose={()=>setDocument(null)}><DialogTitle>{document?.number}</DialogTitle><DialogContent>{document&&<iframe title={document.number} sandbox="" srcDoc={freightDocumentHtml(document,t)} style={{width:'100%',height:620,border:0}}/>}</DialogContent><DialogActions><Button onClick={()=>setDocument(null)}>{t.close}</Button><Button onClick={()=>printFreightDocument(document,t)}>{t.print}</Button></DialogActions></Dialog>
 {form&&<FreightJobEditor key={form.id||form.clientKey} orgId={orgId} prepareApproval={value=>deletionApproval.current.prepare(value)} customerMode saveError={error} t={t} options={{...options,customers:[...(options.self?[options.self]:[]),...options.customers]}} name={row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||''} initial={editorValue(form)} busy={busy} onClose={()=>setForm(null)} onSave={act}/>}

 </ShippingListPage>;
}
