import {documentFileName} from '../utils/documentFileName.mjs';
import {hierarchyBranch} from './hierarchyStyles';
import LocalizedTextField from './LocalizedTextField';
import {explainUserNotice} from '../utils/userNotice';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import BillPartyField from './BillPartyField';
import {companyLogoText} from './CompanyLogoField';
import {isExportHouse,isImportHouse} from '../utils/shippingTradeDirection.mjs';
import {freightDocumentHtml,printFreightDocument} from '../utils/freightPrint';
import {shippingWorkbenchText} from '../constants/shippingWorkbench';
import DecimalAmountField from './DecimalAmountField';
import ShippingCargoRows from './ShippingCargoRows';
import {shippingEditorText} from '../constants/shippingEditor';
import BillDocumentForm from './BillDocumentForm';
import {MenuItem} from '@mui/material';
import {billWorkflowText} from '../constants/billWorkflow';
import {billFormLabels} from '../utils/billFormLayout.mjs';
import VolumeInput from './VolumeInput';

import {createPortal} from 'react-dom';
import PageActions from './PageActions';
import SaveButton from './SaveButton';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import ListDetailLayout from './ListDetailLayout';
import DialogRecordList from './DialogRecordList';
import DialogDetailPanel from './DialogDetailPanel';
import DialogRecordActions from './DialogRecordActions';
import {TextField} from '@mui/material';
import SearchableSelect from './SearchableSelect';
import AppNotice from './AppNotice';
import ShippingChargeDrafts from './ShippingChargeDrafts';
import {usePageDialogs} from './PageDialogProvider';
import {useAppActions} from '../context/AppContext';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {shippingBillText} from '../constants/shippingBills';
import {shippingOperationText} from '../constants/shippingOperations';
import {freightText} from '../constants/freight';
import {billHierarchy,initialBillData} from '../utils/shippingBillData.mjs';
import ShippingBillFile from './ShippingBillFile';
import AppDialog from './AppDialog';
import {DialogTitle,DialogContent} from '@mui/material';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function ShippingBills({job,orgId,languageCode,forwarder,branding,onBrandingSaved,partyMode,createHouseAfterMaster=false,onBeginHouse,onBillExcluded,onBillSaved,onBillSelected,onDirtyChange,onStateChange,onChanged,documentOnly=false,saveActionsTarget,initialBillId,initialKind,initialMasterId,initialImportId,sourceImports=[],onImportSelected}){
 const t=shippingBillText[languageCode]||shippingBillText.en,dialogs=usePageDialogs();
 const [rows,setRows]=useState(job.bills||[]),[selected,setSelected]=useState(()=>initialBillId?(job.bills?.some(row=>row.id===initialBillId)?initialBillId:null):billHierarchy(job.bills||[])[0]?.id||null),[draft,setDraft]=useState(()=>['MASTER','HOUSE'].includes(initialKind)?{id:crypto.randomUUID(),kind:initialKind,partyMode:partyMode==='FORWARDER'?'FORWARDER':'DIRECT',number:'',issuer:isExportHouse(job,forwarder?.country,initialKind)&&!initialImportId?forwarder.name||'':'',masterId:initialKind==='HOUSE'&&job.bills.some(row=>row.id===initialMasterId&&row.kind==='MASTER')?initialMasterId:null,data:{}}:null),[formDirty,setFormDirty]=useState(false),[chargeDirty,setChargeDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [importLoading,setImportLoading]=useState(Boolean(initialImportId)),[importError,setImportError]=useState(false),[importReload,setImportReload]=useState(0);
 useEffect(()=>{if(!initialImportId)return;let active=true;setImportLoading(true);setImportError(false);requestJSON('/freight/transport-jobs/'+job.id+'/bl-imports'+buildQueryString({orgId}),{skipCache:true}).then(result=>{const source=result.rows.find(row=>row.id===initialImportId&&row.kind===initialKind&&row.status==='READY');if(!source)throw Error('BL_ANALYSIS_INVALID');if(active)setDraft(old=>old?{...old,...source.result,data:{...source.result.data,sourceImportId:source.id}}:old);}).catch(()=>{if(active)setImportError(true);}).finally(()=>{if(active)setImportLoading(false);});return()=>{active=false;};},[orgId,job.id,initialImportId,importReload]);
 const houseStarted=useRef(false),autoHouse=useRef(createHouseAfterMaster);const flow=billWorkflowText[languageCode]||billWorkflowText.en;
 const [retryRemoval,setRetryRemoval]=useState(null);
 const removing=useRef(false);
 const dirty=formDirty||chargeDirty,blocked=dirty||busy||!!retryRemoval;
 const exclude=({
  ko:['B/L 제외','이 운송건에서 제외할까요? 연결된 컨테이너 수량을 다시 계산합니다. 원본 파일과 이력은 보존됩니다.','이 운송건과의 연결만 해제할까요? 다른 운송건의 MBL은 유지됩니다.','제외 결과 확인'],
  en:['Exclude B/L','Exclude from this shipment and recalculate containers? The file and history will be kept.','Unlink from this shipment only? Other shipments keep this MBL.','Check exclusion'],
  vi:['Loại B/L','Loại khỏi lô hàng và tính lại số container? Tệp gốc và lịch sử vẫn được giữ.','Chỉ hủy liên kết với lô hàng này? Các lô hàng khác vẫn giữ MBL.','Kiểm tra kết quả']
 })[languageCode]||['Exclude B/L','Exclude from shipment?','Unlink from shipment?','Check exclusion'];
 const [formState,setFormState]=useState({busy:false,uncertain:false}),[chargeState,setChargeState]=useState({busy:false,uncertain:false});
 const markFormState=useCallback(value=>setFormState(value),[]),markChargeState=useCallback(value=>setChargeState(value),[]);
 useEffect(()=>{onStateChange?.({busy:busy||importLoading||formState.busy||chargeState.busy,uncertain:!!retryRemoval||formState.uncertain||chargeState.uncertain});return()=>onStateChange?.({busy:false,uncertain:false});},[busy,retryRemoval,importLoading,formState,chargeState,onStateChange]);
 useEffect(()=>{onDirtyChange?.(blocked);return()=>onDirtyChange?.(false);},[blocked,onDirtyChange]);
 useEffect(()=>{if(!blocked)setRows(job.bills||[]);},[job.bills]);
 const canEdit=job.receiptStatus==='ACCEPTED'&&job.status!=='CANCELLED';
 const [chargeRevision,setChargeRevision]=useState(0);
 const chargesSaved=useCallback(()=>setChargeRevision(value=>value+1),[]);
 const current=draft||rows.find(row=>row.id===selected);
 const [originalOpen,setOriginalOpen]=useState(false),entry=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const originalId=current?.data?.sourceImportId;
 const legacyHouse=isImportHouse(job,forwarder?.country,current?.kind)&&!originalId;
 const discard=async()=>!dirty||await dialogs.confirm('',{purpose:'discard'});
 const choose=async row=>{if(busy||retryRemoval||formState.busy||formState.uncertain||chargeState.busy||chargeState.uncertain||row.id===selected&&!draft)return;if(!await discard())return;setDraft(null);setSelected(row.id);setError('');onBillSelected?.(row);};

 const saved=row=>{setRows(old=>[...old.filter(value=>value.id!==row.id),{...old.find(value=>value.id===row.id),...row}]);if(autoHouse.current&&row.kind==='MASTER'&&!houseStarted.current){houseStarted.current=true;setSelected(null);setDraft({id:crypto.randomUUID(),kind:'HOUSE',number:'',issuer:'',masterId:row.id,data:{}});onBeginHouse?.(row.id,row);}else{setSelected(row.id);setDraft(null);onBillSaved?.(row);}onChanged?.();};
 const remove=async row=>{
  if(removing.current||busy||!canEdit||formState.busy||formState.uncertain||chargeState.busy||chargeState.uncertain)return;
  removing.current=true;
  const shared=row.kind==='MASTER'&&(row.jobId!==job.id||row.linkedJobCount>1);
  const request=retryRemoval||{
   url:'/freight/transport-jobs/'+job.id+(shared?'/master-links/':'/bills/')+row.id+buildQueryString({orgId}),
   body:JSON.stringify(shared?{version:job.version,requestId:crypto.randomUUID()}:{version:row.version,jobVersion:job.version,exclude:true})
  };
  try{
   if(!retryRemoval&&(!await discard()||!await dialogs.confirm(exclude[shared?2:1],{title:exclude[0]+' · '+row.number,confirmLabel:exclude[0]})))return;
   setBusy(true);setError('');
   await requestJSON(request.url,{method:'DELETE',body:request.body});
   const next=rows.filter(value=>value.id!==row.id);
   setRetryRemoval(null);setRows(next);setSelected(next.find(item=>item.kind===row.kind)?.id||null);setDraft(null);
   onBillExcluded?.(row);onChanged?.();
  }catch(e){
   setRetryRemoval(isDefinitiveRequestError(e)?null:request);
   setError(explainUserNotice(e,e.message==='FREIGHT_BILL_HAS_DOCUMENTS'?t.hasDocuments:e.message==='FREIGHT_BILL_HAS_CHARGES'?t.hasCharges:e.message==='FREIGHT_MASTER_HAS_HOUSES'?t.hasHouses:t.failed,languageCode));
  }finally{removing.current=false;setBusy(false);}
 };
 const markForm=useCallback(value=>setFormDirty(value),[]),markCharges=useCallback(value=>setChargeDirty(value),[]);
 const pickerRows=rows.filter(row=>row.kind===current?.kind);
 const pendingImports=sourceImports.filter(row=>!row.registeredBillId&&row.kind===current?.kind&&!rows.some(bill=>bill.id===row.registeredBillId||bill.data?.sourceImportId===row.id));
 return <Stack spacing={2} data-shipping-bills>
  {legacyHouse&&current.version&&<AppNotice severity="info">{({
   ko:'원본 파일 없이 작성된 기존 HBL입니다. 조회만 가능합니다. 해외 파트너의 HBL은 House BL 탭의 +에서 업로드하세요.',
   en:'This existing HBL has no source file and is read-only. Use + on the House BL tab to upload the partner’s HBL.',
   vi:'HBL cũ này không có tệp gốc và chỉ có thể xem. Dùng dấu + trên thẻ House BL để tải lên HBL của đối tác.'
  })[languageCode]}</AppNotice>}
  {error&&<AppNotice severity="error">{error}</AppNotice>}
  {(documentOnly&&current?.version||originalId)&&<Stack direction="row" alignItems="center" gap={1} flexWrap="wrap" justifyContent="flex-end">
  {documentOnly&&!draft&&pickerRows.length+pendingImports.length>1&&<TextField select size="small" data-bl-document-picker label={current.kind==='MASTER'?flow.master:flow.house} value={selected||''} disabled={busy||!!retryRemoval||formState.busy||formState.uncertain||chargeState.busy||chargeState.uncertain} sx={{flex:'1 1 200px',maxWidth:440,mr:'auto'}} onChange={async e=>{const row=pickerRows.find(item=>item.id===e.target.value);if(row)choose(row);else{const source=pendingImports.find(item=>'import:'+item.id===e.target.value);if(source&&await discard())onImportSelected?.(source);}}}>{pickerRows.map(row=><MenuItem key={row.id} value={row.id}>{row.number}{row.kind==='HOUSE'?' · '+(rows.find(master=>master.id===row.masterId)?.number||flow.standalone):''}</MenuItem>)}{pendingImports.map(row=><MenuItem key={'import:'+row.id} value={'import:'+row.id}>{row.result?.number||row.fileName}</MenuItem>)}</TextField>}
  {documentOnly&&current?.version&&canEdit&&<Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={1}>
   <Button data-exclude-bill color="error" size="small" disabled={busy||formState.busy||formState.uncertain||chargeState.busy||chargeState.uncertain} onClick={()=>remove(current)}>{retryRemoval?exclude[3]:exclude[0]}</Button>
  </Stack>}
  {originalId&&!job.removedImportIds?.includes(originalId)&&<Button sx={{alignSelf:'flex-end'}} onClick={()=>setOriginalOpen(true)}>{entry.original}</Button>}
  </Stack>}
  {originalOpen&&originalId&&<AppDialog open fullWidth maxWidth="lg" onClose={()=>setOriginalOpen(false)}><DialogTitle>{entry.original}</DialogTitle><DialogContent><ShippingBillFile jobId={job.id} orgId={orgId} importId={originalId} languageCode={languageCode}/></DialogContent></AppDialog>}
  <ListDetailLayout viewportBound listWidth="minmax(220px,280px)" detailWidth="minmax(0,1fr)" list={!documentOnly&&rows.length>0&&<DialogRecordList rows={billHierarchy(rows)} selectedKey={selected} onSelect={choose} onPreview={row=>{if(!blocked&&!draft){setSelected(row.id);setError('');}}} previewDisabled={blocked||!!draft} disabled={busy} languageCode={languageCode} columns={[{key:'number',label:t.number,value:row=><Box component="span" sx={{pl:row.depth?2:0,...(row.depth&&!row.unlinked?hierarchyBranch({left:0,width:theme=>theme.spacing(1.5)}):{})}}>{row.kind==='MASTER'?flow.master:flow.house} · {row.number}{row.unlinked&&<Typography variant="caption" display="block">{t.unlinked}</Typography>}</Box>}]}/>}
   detail={importLoading?<Typography>{t.loading||'...'}</Typography>:importError?<AppNotice severity="error" action={<Button onClick={()=>setImportReload(value=>value+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>:current?<Stack spacing={2}>
    <BillForm saveActionsTarget={saveActionsTarget} key={current.id+':'+(current.version?'saved':'new')} initial={current} rows={rows} job={job} forwarder={forwarder} branding={branding} onBrandingSaved={onBrandingSaved} orgId={orgId} languageCode={languageCode} readOnly={!canEdit||legacyHouse} disabled={busy||!!retryRemoval} onBusyChange={setBusy} onDirtyChange={markForm} onStateChange={markFormState} onSaved={saved} onDocumentSaved={onChanged} onDelete={!documentOnly&&current.version?()=>remove(current):undefined}/>
    {current.version&&canEdit&&current.jobId!==job.id&&current.kind==='MASTER'&&<Typography variant="caption" color="text.secondary">{({ko:'MBL 금액은 등록 업무에서 관리합니다.',en:'MBL charges are managed in its source job.',vi:'Chi Phí MBL Được Quản Lý Trong Công Việc Gốc.'})[languageCode]}</Typography>}
    {current.version&&canEdit&&current.jobId===job.id&&<ShippingChargeDrafts key={current.id} billId={current.id} orgId={orgId} jobId={job.id} languageCode={languageCode} readOnly onDirtyChange={markCharges} onStateChange={markChargeState} refreshKey={job.version+':'+chargeRevision} onSaved={chargesSaved}/>}
   </Stack>:null}/>

 </Stack>;
}
function BillForm({saveActionsTarget,initial,rows,job,forwarder,branding,onBrandingSaved,orgId,languageCode,readOnly,disabled,onBusyChange,onDirtyChange,onStateChange,onSaved,onDocumentSaved,onDelete}){
 const t=shippingBillText[languageCode]||shippingBillText.en,f=freightText[languageCode]||freightText.en,dialogs=usePageDialogs(),{showNotification,navigateToPath}=useAppActions();
 const flow=billWorkflowText[languageCode]||billWorkflowText.en;
 const imported=isImportHouse(job,forwarder?.country,initial.kind);
 const logoText=companyLogoText[languageCode]||companyLogoText.en;
 const operation=shippingOperationText[languageCode]||shippingOperationText.en;
 const fieldLabel=key=>(job.mode==='AIR'?({vessel:operation.flight,voyage:operation.flightNumber,origin:operation.originAirport,destination:operation.destinationAirport})[key]:null)||billFormLabels[key]|| (key==='origin'&&['SEA','AIR'].includes(job.mode)?operation[job.mode==='SEA'?'loadingPort':'originAirport']:key==='destination'&&['SEA','AIR'].includes(job.mode)?operation[job.mode==='SEA'?'dischargePort':'destinationAirport']:key==='vessel'?operation[job.mode==='AIR'?'flight':'vessel']:key==='voyage'?operation[job.mode==='AIR'?'flightNumber':'voyage']:t[key]||f[key]);
 const [baseline,setBaseline]=useState(()=>({...initial,data:initialBillData(job,initial,rows.find(row=>row.id===initial.masterId),{...forwarder,logoDataUrl:branding?.logoDataUrl})}));
 const [value,setValue]=useState(baseline),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),pending=useRef(null),lock=useRef(false),live=useRef(true);
 const [printing,setPrinting]=useState(false),[printUncertain,setPrintUncertain]=useState(false),printPending=useRef(null),downloadPending=useRef(false),printLock=useRef(false);
 const printLabels=shippingWorkbenchText[languageCode]||shippingWorkbenchText.en;
 const dirty=JSON.stringify(value)!==JSON.stringify(baseline),blocked=readOnly||disabled||busy||printing||uncertain||printUncertain;
 useUnsavedChanges(dirty||uncertain||printing||printUncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{onDirtyChange?.(dirty||uncertain||printing||printUncertain);return()=>onDirtyChange?.(false);},[dirty,uncertain,printing,printUncertain,onDirtyChange]);
 useEffect(()=>{onStateChange?.({busy:busy||printing,uncertain:uncertain||printUncertain});return()=>onStateChange?.({busy:false,uncertain:false});},[busy,uncertain,printing,printUncertain,onStateChange]);
 useEffect(()=>{if(!dirty&&!busy&&!uncertain&&initial.version>baseline.version){const next={...initial,data:initialBillData(job,initial,rows.find(row=>row.id===initial.masterId))};setBaseline(next);setValue(next);}},[initial.version]);
 const save=async()=>{
  if(lock.current||disabled||readOnly||printing||printUncertain)return;if((imported||value.kind==='MASTER'||job.mode!=='SEA')&&!value.number.trim()){setError(t.required);return;}
  lock.current=true;setBusy(true);onBusyChange(true);setError('');
  pending.current=pending.current||{id:value.id,kind:value.kind,number:value.number,issuer:value.issuer,masterId:value.masterId,data:value.data,...(value.version?{version:value.version}:{})};
  try{const saved=await requestJSON('/freight/transport-jobs/'+job.id+'/bills'+(value.version?'/'+value.id:'')+buildQueryString({orgId}),{method:value.version?'PUT':'POST',body:JSON.stringify(pending.current)});if(live.current){const next={...value,...saved};setValue(next);setBaseline(next);pending.current=null;setUncertain(false);showNotification(t.saved,'success');onSaved(saved);}}
  catch(e){const unknown=!isDefinitiveRequestError(e);if(!unknown)pending.current=null;if(live.current){setUncertain(unknown);setError(explainUserNotice(e, ({FREIGHT_MBL_NUMBER_EXISTS:flow.masterNumberExists,FREIGHT_HBL_NUMBER_EXISTS:flow.numberExists,FREIGHT_HBL_NUMBER_IMMUTABLE:flow.immutable,FREIGHT_HBL_NUMBER_EXHAUSTED:flow.numberExhausted,FREIGHT_SURRENDER_CONFIRMATION_REQUIRED:flow.confirmationRequired,FREIGHT_SURRENDER_REASON_REQUIRED:flow.reasonRequired})[e.message]||t.failed, languageCode));}}
  finally{lock.current=false;if(live.current)setBusy(false);onBusyChange(false);}
 };
 const print=async(download=false)=>{
  if(printLock.current||disabled||readOnly||busy||uncertain||!printPending.current&&(!value.version||dirty))return;
  if(printPending.current)download=downloadPending.current;
  else downloadPending.current=download;
  const popup=download?null:window.open('','_blank','width=900,height=800');if(!download&&!popup){setError(flow.failed);return;}if(popup)popup.opener=null;printLock.current=true;setPrinting(true);setError('');
  try{
   if(!printPending.current){const latest=await requestJSON('/freight/transport-jobs/'+job.id+buildQueryString({orgId}),{skipCache:true});const bill=latest.bills?.find(row=>row.id===value.id);if(!bill||bill.version!==value.version)throw new Error('FREIGHT_CHANGED');printPending.current={clientKey:crypto.randomUUID(),version:latest.version,kind:'HOUSE_DRAFT',billId:value.id,billVersion:value.version,fields:{}};}
   const output=await requestJSON('/freight/transport-jobs/'+job.id+'/documents'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(printPending.current)});printPending.current=null;if(!live.current){popup?.close();return;}
   setPrintUncertain(false);onDocumentSaved?.();
   if(!download){printFreightDocument(output,printLabels,popup);return;}
   const {buildDocumentPdfBlob}=await import('../utils/issuedInvoicePdf');
   const blob=await buildDocumentPdfBlob(freightDocumentHtml(output,printLabels),value.number);
   if(!live.current)return;
   const link=document.createElement('a'),url=URL.createObjectURL(blob);
   link.download=output.fileName||documentFileName(value.number,'pdf');link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){popup?.close();if(live.current){const unknown=!!printPending.current&&(!isDefinitiveRequestError(e));setPrintUncertain(unknown);if(!unknown)printPending.current=null;setError(explainUserNotice(e, e.message==='FREIGHT_CHANGED'?printLabels.failed:flow.failed, languageCode));}}
  finally{printLock.current=false;if(live.current)setPrinting(false);}
 };
 const field=(key,multiline=false)=> ['shipper','consignee','notify'].includes(key)?<BillPartyField key={key} name={key} label={fieldLabel(key)} value={value.data[key]} disabled={blocked} orgId={orgId} customerId={job.customerId} languageCode={languageCode} onChange={next=>patch(key,next)}/>:key==='cbm'?<VolumeInput key={key} label={fieldLabel(key)} value={value.data.cbm} formula={value.data.cbmFormula} quantity={value.data.quantity} languageCode={languageCode} disabled={blocked} onChange={patch=>setValue(old=>({...old,data:{...old.data,...patch}}))}/>:['quantity','weightKg','originalCount'].includes(key)?<DecimalAmountField fullWidth size="small" key={key} name={key} label={fieldLabel(key)} value={value.data[key]??''} disabled={blocked} integerOnly={key==='originalCount'} maxIntegerDigits={key==='originalCount'?2:16} decimalScale={4} onValueChange={next=>setValue(old=>({...old,data:{...old.data,[key]:next}}))}/>:<LocalizedTextField fullWidth size="small" key={key} name={key==='voyage'?'voyageNumber':key} label={fieldLabel(key)} value={value.data[key]||''} multiline={multiline} type={['etd','eta','issueDate','onBoardDate'].includes(key)?'date':undefined} minRows={multiline?(key==='cargo'||key==='marks'?8:3):undefined} inputProps={{title:value.data[key]||'','data-text-case':job.mode==='SEA'&&['origin','destination'].includes(key)?'upper':['placeOfReceipt','placeOfDelivery','finalDestination','issuePlace'].includes(key)?'title':undefined,'aria-label':fieldLabel(key),maxLength:key==='cargo'?4000:['shipper','consignee','notify','deliveryAgent','marks'].includes(key)?2000:['originalCount'].includes(key)?2:500}} slotProps={{inputLabel:{shrink:true}}} disabled={blocked} onChange={event=>setValue(old=>({...old,data:{...old.data,[key]:event.target.value}}))}/>;
 const patch=(key,next)=>setValue(old=>({...old,data:{...old.data,[key]:next}}));
 const applyLogo=async logo=>{if(!blocked&&(!value.version||await dialogs.confirm(flow.replaceLogo)))patch('logoDataUrl',logo);};
 const grid={display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:'repeat(2,minmax(0,1fr))'},gap:2};
 return <>{saveActionsTarget&&createPortal(<PageActions primary={!readOnly&&<SaveButton loading={busy} disabled={disabled||printing||printUncertain||!uncertain&&value.version&&!dirty} onClick={save}>{uncertain?t.retry:t.save}</SaveButton>}/>,saveActionsTarget)}<DialogDetailPanel actions={!imported&&value.kind==='HOUSE'&&job.mode==='SEA'&&!readOnly&&<Stack direction="row" gap={1}>
   <Button variant="outlined" disabled={disabled||busy||printing||uncertain||!printUncertain&&(!value.version||dirty)} onClick={()=>print()}>{printUncertain?t.retry:printLabels.print}</Button>
   <Button variant="outlined" disabled={blocked||!value.version||dirty} onClick={()=>print(true)}>PDF</Button>
  </Stack>} sx={{maxHeight:'none'}} contentProps={{sx:{overflowY:'visible'}}} title={(value.kind==='MASTER'?flow.master:flow.house)+' · '+(value.number||t.title)+(value.kind==='MASTER'&&initial.linkedJobCount>1?' · '+initial.linkedJobCount+' '+({ko:'연결 업무',en:'Linked Jobs',vi:'Công Việc Liên Kết'})[languageCode]:'')} footer={(saveActionsTarget===undefined||!readOnly&&!uncertain&&onDelete)&&<DialogRecordActions busy={busy} onDelete={!readOnly&&!uncertain?onDelete:undefined} deleteDisabled={disabled||printing||printUncertain} deleteLabel={t.remove} onSave={saveActionsTarget===undefined&&!readOnly?save:undefined} saveLabel={uncertain?t.retry:t.save} saveDisabled={disabled||printing||printUncertain||!uncertain&&value.version&&!dirty}/>}><Stack spacing={2}>
  {error&&<AppNotice severity="error">{error}</AppNotice>}
  <BillDocumentForm containerField={job.mode==='SEA'&&job.data.shipmentType==='FCL'&&<Stack spacing={1}>{!(value.data.containers||[]).length&&<Button disabled={blocked} onClick={()=>setValue(old=>({...old,data:{...old.data,containers:[{size:'20',type:'DC',count:'1'}]}}))}>{(shippingEditorText[languageCode]||shippingEditorText.en).add}</Button>}<ShippingCargoRows containers rows={value.data.containers||[]} disabled={blocked} onChange={containers=>setValue(old=>({...old,data:{...old.data,containers}}))} t={shippingEditorText[languageCode]||shippingEditorText.en} e={operation}/></Stack>} field={field} logo={imported||value.kind==='MASTER'?null:value.data.logoDataUrl} logoLabel={logoText.title} logoActions={!imported&&value.kind!=='MASTER'&&!readOnly&&<Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent="center"><Button variant="outlined" disabled={blocked||!branding?.logoDataUrl} onClick={()=>applyLogo(branding.logoDataUrl)}>{flow.logo}</Button>{value.data.logoDataUrl&&<Button disabled={blocked} onClick={()=>applyLogo('')}>{flow.removeLogo}</Button>}{branding?.canEdit&&<Button disabled={blocked} onClick={()=>navigateToPath('/business')}>{logoText.manage}</Button>}{!branding?.logoDataUrl&&<Typography variant="caption">{logoText.missing}</Typography>}</Stack>}
   numberField={<TextField fullWidth size="small" name="billNumber" label={t.number} value={value.number} placeholder={!imported&&value.kind==='HOUSE'&&job.mode==='SEA'?flow.autoNumber:undefined} disabled={blocked} slotProps={{inputLabel:{shrink:true},htmlInput:{readOnly:value.kind==='HOUSE'&&(!value.data.sourceImportId&&job.mode==='SEA'||value.houseNumberManaged),maxLength:120,'aria-label':t.number,'data-text-case':'preserve'}}} onChange={e=>setValue(old=>({...old,number:e.target.value}))}/>}
   issuerField={<TextField fullWidth size="small" label={t.issuer} value={value.issuer} disabled={blocked} slotProps={{inputLabel:{shrink:true},htmlInput:{maxLength:200}}} onChange={e=>setValue(old=>({...old,issuer:e.target.value}))}/>}
   masterField={value.kind==='HOUSE'&&<SearchableSelect label={flow.master} languageCode={languageCode} disabled={blocked} options={rows.filter(row=>row.kind==='MASTER')} value={rows.find(row=>row.id===value.masterId)||null} getOptionLabel={row=>row.number} getLookupCode={row=>row.number} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,row)=>setValue(old=>({...old,masterId:row?.id||null}))}/>}/>

  {!imported&&job.mode==='SEA'&&value.kind==='HOUSE'&&<Stack data-bl-surrender spacing={1.5}><Typography component="h3" variant="subtitle1">{flow.release}</Typography><Box sx={grid}>
   <TextField select label={flow.release} value={value.data.releaseType||'ORIGINAL'} disabled={blocked} onChange={e=>patch('releaseType',e.target.value)}><MenuItem value="ORIGINAL">{flow.original}</MenuItem><MenuItem value="SEA_WAYBILL" disabled={!!value.data.surrenderStatus&&value.data.surrenderStatus!=='NONE'}>{flow.waybill}</MenuItem></TextField>
   <TextField select label="Surrender" value={value.data.surrenderStatus||'NONE'} disabled={blocked||value.data.releaseType==='SEA_WAYBILL'} onChange={e=>patch('surrenderStatus',e.target.value)}>{[['NONE',flow.none],['REQUESTED',flow.requested],['CONFIRMED',flow.confirmed]].map(([key,label])=><MenuItem key={key} value={key}>{label}</MenuItem>)}</TextField>
   {value.data.surrenderStatus&&value.data.surrenderStatus!=='NONE'&&<><LocalizedTextField type="date" label={flow.requestDate} value={value.data.surrenderRequestedAt||''} disabled={blocked} slotProps={{inputLabel:{shrink:true}}} onChange={e=>patch('surrenderRequestedAt',e.target.value)}/><LocalizedTextField type="date" label={flow.confirmDate} value={value.data.surrenderConfirmedAt||''} disabled={blocked} slotProps={{inputLabel:{shrink:true}}} onChange={e=>patch('surrenderConfirmedAt',e.target.value)}/><TextField label={flow.reference} value={value.data.surrenderReference||''} disabled={blocked} slotProps={{htmlInput:{maxLength:500}}} onChange={e=>patch('surrenderReference',e.target.value)}/></>}
   <TextField label={flow.reason} value={value.data.surrenderReason||''} disabled={blocked} slotProps={{htmlInput:{maxLength:1000}}} onChange={e=>patch('surrenderReason',e.target.value)}/>
  </Box><Typography variant="caption" color="text.secondary">{flow.surrenderNote}</Typography></Stack>}
 </Stack></DialogDetailPanel></>;
}
