import ShippingBillView,{billViewRows} from './ShippingBillView';
import {explainUserNotice} from '../utils/userNotice';
import {createPortal} from 'react-dom';
import ShippingBillConnections from './ShippingBillConnections';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import SplitActionTab from './SplitActionTab';
import AddActionButton from './AddActionButton';
import {RecordOpenButton,RecordText} from './RecordInteraction';
import {billWorkflowText} from '../constants/billWorkflow';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,Stack,Typography,TextField,MenuItem,DialogTitle,DialogContent,DialogActions} from '@mui/material';
import AppDialog from './AppDialog';
import EntityDetailSection from './EntityDetailSection';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import RecordDetails from './RecordDetails';
import PageActions from './PageActions';
import SearchInput from './SearchInput';
import AppNotice from './AppNotice';
import {usePageDialogs} from './PageDialogProvider';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingOperationText} from '../constants/shippingOperations';

export default function ShippingWorkDocuments({job,orgId,languageCode,forwarder,compact=false,toolbar=false,externalView=false,actions,onOpen,onCreate,onChanged,onDirtyChange,onReturnDetail,onPanelChange,onSelectPanel,editorKind,draftKinds=[],returnVersion=0,busy=false,connectionsTarget,viewRequest,refreshKey=0,onCorrect,onImportsChange}){
 const flow=billWorkflowText[languageCode]||billWorkflowText.en;
 const labels=shippingOperationText[languageCode]||shippingOperationText.en,t=job.mode==='AIR'&&job.service!=='EXPRESS'?Object.fromEntries(Object.entries(labels).map(([key,value])=>[key,value.replaceAll('MBL','MAWB').replaceAll('HBL','HAWB').replaceAll('mBL','MAWB').replaceAll('hBL','HAWB').replaceAll('B/L','AWB')])):labels,dialogs=usePageDialogs();
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[rows,setRows]=useState([]),[selected,setSelected]=useState(null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(false),[reload,setReload]=useState(0),[working,setWorking]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState('');
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
 const [house,setHouse]=useState(null),[houseMaster,setHouseMaster]=useState('');
 const assignPending=useRef(null);
 const pending=useRef(null),lock=useRef(false),canEdit=job.receiptStatus==='ACCEPTED'&&job.status!=='CANCELLED',masters=job.bills.filter(row=>row.kind==='MASTER'),houses=job.bills.filter(row=>row.kind==='HOUSE');
 const [imports,setImports]=useState([]),[importReload,setImportReload]=useState(0);
 useEffect(()=>{let active=true,timer;const load=async()=>{try{const result=await requestJSON('/freight/transport-jobs/'+job.id+'/bl-imports'+buildQueryString({orgId}),{skipCache:true});if(!active)return;setImports(result.rows);if(result.rows.some(row=>['PENDING','PROCESSING'].includes(row.status)))timer=setTimeout(load,5000);}catch{if(active)setImports([]);}};if(job.receiptStatus==='ACCEPTED')void load();return()=>{active=false;clearTimeout(timer);};},[job.id,orgId,job.version,refreshKey,importReload]);
 useEffect(()=>{if(viewRequest)setPanel(viewRequest.kind);},[viewRequest]);
 useEffect(()=>{onImportsChange?.(imports);},[imports,onImportsChange]);
 const [panel,setPanel]=useState(null),hasBills=job.service!=='EXPRESS'&&['SEA','AIR'].includes(job.mode)||job.bills.length>0;
 useEffect(()=>{setPanel(null);setOpen(false);setHouse(null);},[returnVersion,job.id]);
 useEffect(()=>{onPanelChange?.(panel);},[panel,onPanelChange]);
 useEffect(()=>{if(editorKind)setPanel(editorKind);},[editorKind]);
 const selectPanel=async kind=>{if(blocked||onSelectPanel&&await onSelectPanel(kind)===false)return;setPanel(old=>editorKind?kind:old===kind?null:kind);};
 const returnDetail=async()=>{if(busy||working||uncertain)return;if(onReturnDetail&&await onReturnDetail()===false)return;setPanel(null);setOpen(false);};
 useEffect(()=>{onDirtyChange?.(working||uncertain||Boolean(house&&houseMaster!==(house.masterId||'')));return()=>onDirtyChange?.(false);},[working,uncertain,house,houseMaster,onDirtyChange]);
 useEffect(()=>{if(!open)return;let live=true;setLoading(true);(setNoticeLoadErrorCause(null), setLoadError(false));const timer=setTimeout(()=>{requestJSON('/freight/transport-jobs/'+job.id+'/master-bills'+buildQueryString({orgId,q:query}),{skipCache:true}).then(value=>{if(live)setRows(value.rows);}).catch((noticeFailure)=>live&&(setNoticeLoadErrorCause(noticeFailure), setLoadError(true))).finally(()=>live&&setLoading(false));},150);return()=>{live=false;clearTimeout(timer);};},[open,query,reload,job.id,orgId]);
 const act=async(row,remove=false)=>{
  if(lock.current||!canEdit||busy)return;
  if(remove&&!pending.current&&!await dialogs.confirm(t.unlinkConfirm.replace('{number}',row.number)))return;
  pending.current=pending.current||{masterId:row.id,remove,body:{version:job.version,requestId:crypto.randomUUID()}};
  const value=pending.current;lock.current=true;setWorking(true);setError('');
  try{await requestJSON('/freight/transport-jobs/'+job.id+'/master-links/'+encodeURIComponent(value.masterId)+buildQueryString({orgId}),{method:value.remove?'DELETE':'POST',body:JSON.stringify(value.body)});pending.current=null;setUncertain(false);setOpen(false);setSelected(null);onChanged?.();}
  catch(e){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);if(!unknown)pending.current=null;setError(explainUserNotice(e, e.message==='FREIGHT_MASTER_HAS_HOUSES'?t.unlinkHouses:e.message==='FREIGHT_BILL_HAS_CHARGES'?t.unlinkCharges:e.status===409?t.conflict:t.failed, languageCode));}
  finally{lock.current=false;setWorking(false);}
 };
 const retryImport=async analysis=>{
  if(lock.current||busy)return;lock.current=true;setWorking(true);setError('');
  try{await requestJSON('/freight/transport-jobs/'+job.id+'/bl-imports/'+encodeURIComponent(analysis.id)+'/retry'+buildQueryString({orgId}),{method:'POST',body:'{}'});setImportReload(n=>n+1);onChanged?.();}
  catch(error){setError(explainUserNotice(error,t.failed,languageCode));}
  finally{lock.current=false;setWorking(false);}
 };
 const blocked=busy||working||uncertain;
 const assignHouse=async()=>{
  if(lock.current||busy)return;lock.current=true;setWorking(true);setError('');
  assignPending.current=assignPending.current||{id:house.id,body:{version:house.version,kind:house.kind,number:house.number,issuer:house.issuer,data:house.data,masterId:houseMaster||null}};
  try{const pending=assignPending.current;await requestJSON('/freight/transport-jobs/'+job.id+'/bills/'+pending.id+buildQueryString({orgId}),{method:'PUT',body:JSON.stringify(pending.body)});assignPending.current=null;setUncertain(false);setHouse(null);onChanged?.();}
  catch(error){const unknown=!isDefinitiveRequestError(error);setUncertain(unknown);if(!unknown)assignPending.current=null;setError(explainUserNotice(error,error.status===409?t.conflict:t.failed,languageCode));}
  finally{lock.current=false;setWorking(false);}
 };
 const entry=(row,kind)=><Stack key={row.id} direction="row" useFlexGap flexWrap="wrap" alignItems="center" gap={1} sx={{py:1,borderBottom:1,borderColor:'divider'}}>
  <Box sx={{flex:1,minWidth:140}}><RecordText>{row.number}</RecordText><Typography variant="caption" display="block" color="text.secondary">{kind==='MASTER'?[row.issuer,row.linkedJobCount>1?t.sharedCount.replace('{count}',row.linkedJobCount):''].filter(Boolean).join(' · '):row.masterId?masters.find(master=>master.id===row.masterId)?.number:t.standaloneHouse}</Typography></Box>
  {kind==='MASTER'&&<Box sx={{flexBasis:'100%',order:2}}><Typography variant="body2">{[row.data?.vessel,row.data?.voyage].filter(Boolean).join(' · ')}</Typography><Typography variant="caption" color="text.secondary">{[row.data?.etd&&`${t.etd}: ${row.data.etd}`,row.data?.eta&&`${t.eta}: ${row.data.eta}`].filter(Boolean).join(' · ')}</Typography></Box>}
  <RecordOpenButton disabled={blocked} onOpen={()=>onOpen(row.id)}>{t.openDocument}</RecordOpenButton>{kind==='MASTER'&&canEdit&&!draftKinds.length&&<AddActionButton disabled={blocked} showLabel title={flow.addHouse} onClick={()=>onCreate('HOUSE',row.id)}/>}{kind==='MASTER'&&canEdit&&<Button type="button" size="small" disabled={blocked} onClick={()=>act(row,true)}>{t.unlink}</Button>}
 </Stack>;
 return <Stack spacing={1.5} data-shipping-work-documents>
  {toolbar&&<Box data-shipping-work-actions sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:`repeat(${hasBills?4:2},minmax(0,1fr))`},gap:1}}>
   <Button type="button" variant={!panel&&!externalView?'contained':'outlined'} disabled={blocked} aria-current={!panel&&!externalView?'page':undefined} onClick={returnDetail}>{t.shipmentContents}</Button>
   {hasBills&&['MASTER','HOUSE'].map(kind=><SplitActionTab key={kind} data-bl-tab={kind} selected={panel===kind&&!externalView} disabled={blocked} controls={`shipping-${job.id}-${kind}`} onClick={()=>selectPanel(kind)} addLabel={kind==='MASTER'?flow.addMaster:flow.addHouse} addDisabled={draftKinds.length>0} onAdd={canEdit?()=>onCreate(kind):undefined}>{job.mode==='AIR'?(kind==='MASTER'?'MAWB':'HAWB'):(kind==='MASTER'?flow.master:flow.house)} ({billViewRows(job.bills,imports,kind).length})</SplitActionTab>)}

   {actions}
  </Box>}
  {connectionsTarget&&createPortal(<ShippingBillConnections job={job} t={t} languageCode={languageCode} disabled={blocked} canLink={hasBills&&canEdit&&!draftKinds.length} onLink={()=>{setError('');setOpen(true);}} onUnlink={row=>act(row,true)} onAssign={row=>{setError('');setHouse(row);setHouseMaster(row.masterId||'');}} onOpen={onOpen}/>,connectionsTarget)}
  {house&&<AppDialog open fullWidth maxWidth="sm" onClose={()=>{if(!blocked)setHouse(null);}}><DialogTitle>{house.number} · {t.link}</DialogTitle><DialogContent><TextField select fullWidth value={houseMaster} label={job.mode==='AIR'?'MAWB':'MBL'} disabled={blocked} onChange={event=>setHouseMaster(event.target.value)}><MenuItem value="">{t.standaloneHouse}</MenuItem>{masters.map(master=><MenuItem key={master.id} value={master.id}>{master.number}</MenuItem>)}</TextField>{error&&<AppNotice severity="error">{error}</AppNotice>}</DialogContent><DialogActions><Button disabled={blocked} onClick={()=>setHouse(null)}>{labels.close}</Button><Button variant="contained" disabled={busy||working} onClick={assignHouse}>{uncertain?t.retry:t.link}</Button></DialogActions></AppDialog>}
  {error&&!open&&<AppNotice severity="error" action={uncertain?<Button onClick={()=>act({id:pending.current.masterId})}>{t.retry}</Button>:undefined}>{error}</AppNotice>}
  {!editorKind&&!externalView&&panel&&billViewRows(job.bills,imports,panel).length>0&&<ShippingBillView initialId={viewRequest?.kind===panel?viewRequest.importId:undefined} key={panel+':'+(viewRequest?.token||'')} job={job} orgId={orgId} languageCode={languageCode} rows={billViewRows(job.bills,imports,panel)} onEdit={onOpen} onCorrect={onCorrect} onRetry={retryImport} disabled={blocked}/>}
  {!editorKind&&!externalView&&(!panel||!billViewRows(job.bills,imports,panel).length)&&<Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:compact||toolbar?'minmax(0,1fr)':'repeat(2,minmax(0,1fr))'},gap:toolbar&&!panel?0:2}}>
   {(!toolbar||panel==='MASTER')&&<Box id={`shipping-${job.id}-MASTER`}><EntityDetailSection title={t.masterSection} actions={canEdit&&!draftKinds.length&&<Stack direction="row" useFlexGap flexWrap="wrap" gap={1}><Button type="button" disabled={blocked} onClick={()=>{setError('');setOpen(true);}}>{t.linkMaster}</Button><Button type="button" disabled={blocked} onClick={()=>onCreate('MASTER')}>{t.newMaster}</Button></Stack>}>{masters.length?masters.map(row=><Box key={row.id}>{entry(row,'MASTER')}<Box sx={{pl:3}}>{houses.filter(house=>house.masterId===row.id).map(house=>entry(house,'HOUSE'))}</Box></Box>):<Typography variant="body2" color="text.secondary">{t.noMaster}</Typography>}</EntityDetailSection></Box>}
   {(!toolbar||panel==='HOUSE')&&<Box id={`shipping-${job.id}-HOUSE`}><EntityDetailSection title={t.houseSection} actions={canEdit&&!draftKinds.length&&<Button type="button" disabled={blocked} onClick={()=>onCreate('HOUSE')}>{t.newHouse}</Button>}>{houses.length?houses.map(row=>entry(row,'HOUSE')):<Typography variant="body2" color="text.secondary">{t.noHouse}</Typography>}</EntityDetailSection></Box>}
  </Box>}
  {open&&<ListDetailDialog open maxWidth="lg" title={t.linkMaster} onClose={()=>{if(!working&&!uncertain)setOpen(false);}}
   search={<SearchInput value={query} onChange={e=>setQuery(e.target.value)} label={t.masterSearch}/>}
   list={<DialogRecordList errorCause={noticeLoadErrorCause} rows={rows} columns={[{key:'number',label:job.mode==='AIR'?'MAWB':'MBL',value:row=>row.number},{key:'issuer',label:t.issuer,value:row=>row.issuer}]} selectedKey={selected?.id} onSelect={setSelected} disabled={blocked} loading={loading} error={loadError} onRetry={()=>setReload(n=>n+1)} languageCode={languageCode}/>}
   detail={<Stack spacing={2}>{selected&&<RecordDetails fields={[{key:'number',label:job.mode==='AIR'?'MAWB':'MBL',value:selected.number},{key:'issuer',label:t.issuer,value:selected.issuer},{key:'vessel',label:t.vessel,value:selected.data.vessel},{key:'voyage',label:t.voyage,value:selected.data.voyage},{key:'etd',label:t.etd,value:selected.data.etd},{key:'eta',label:t.eta,value:selected.data.eta}]}/ >}{error&&<AppNotice severity="error">{error}</AppNotice>}</Stack>}
   actions={<PageActions secondary={<Button disabled={blocked} onClick={()=>setOpen(false)}>{labels.close}</Button>} primary={<Button variant="contained" disabled={working||loading||loadError||!selected||selected.linked&&!uncertain} onClick={()=>act(selected)}>{uncertain?t.retry:t.link}</Button>}/>}/ >}

 </Stack>;
}
