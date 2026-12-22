import {addressChoiceKey,addressChoices} from '../utils/shippingLocationChoices.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {shippingEnglishValid,shippingEnglishText} from '../utils/shippingEnglish.mjs';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import DialogRecordActions from './DialogRecordActions';
import PageActions from './PageActions';
import SearchInput from './SearchInput';
import React,{useEffect,useRef,useState} from 'react';
import {Button,Stack} from '@mui/material';
import Alert from "./AppNotice";
import ShippingAddressFields,{addressValue} from './ShippingAddressFields';
import {usePageDialogs} from './PageDialogProvider';
import {useAppActions} from '../context/AppContext';
import {shippingEditorText} from '../constants/shippingEditor';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import useUnsavedChanges from '../hooks/useUnsavedChanges';

const record=row=>({id:row.id,selectionKey:row.id,version:row.version,...addressValue({...row.data,label:row.label})});
export default function ShippingAddressBook({orgId,customerId,current,registeredParty,languageCode,onLoad,onClose,title,personLabel,resolveCustomer,locationLookup,disabled=false,testId='shipping-address-book',locationParty}){
 const t=shippingEditorText[languageCode]||shippingEditorText.en,dialogs=usePageDialogs(),{showNotification}=useAppActions();
 const [initial]=useState(()=>({id:crypto.randomUUID(),...addressValue(current),...(current?.address?{selectionKey:'current-location'}:{})}));
 const [scopeCustomerId,setScopeCustomerId]=useState(customerId),[rows,setRows]=useState([]),[edit,setEdit]=useState(initial),[query,setQuery]=useState(''),[loading,setLoading]=useState(!!customerId),[busy,setBusy]=useState(false),[readError,setReadError]=useState(false),[saveError,setSaveError]=useState(false),[uncertain,setUncertain]=useState(false),[reload,setReload]=useState(0);
 const [noticeReadErrorCause,setNoticeReadErrorCause]=useState(null);
 const [noticeSaveErrorCause,setNoticeSaveErrorCause]=useState(null);
 const baseline=useRef(JSON.stringify(initial)),pending=useRef(null),lock=useRef(false),alive=useRef(true),content=useRef(null);
 const blocked=disabled||busy||uncertain,dirty=JSON.stringify(edit)!==baseline.current,englishValid=shippingEnglishValid(edit,JSON.parse(baseline.current),['label','address','contactName']),addressValid=englishValid&&!!edit.address.trim()&&edit.address.length<=160&&(!personLabel||!!edit.label.trim());
 const locationOwner=locationParty?Object.fromEntries(['id','presetId','name','businessNumber','address','contactName','phone','email','country'].filter(key=>locationParty[key]!=null).map(key=>[key,locationParty[key]])):undefined;
 const ownerKey=locationOwner?JSON.stringify(locationOwner):undefined;
 const url='/shipping-requests/presets'+buildQueryString({orgId,customerId:scopeCustomerId,kind:'LOCATION',...(ownerKey?{locationOwner:ownerKey}:{})});
 useUnsavedChanges(dirty||uncertain);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  if(!scopeCustomerId)return;
  let live=true;setLoading(true);(setNoticeReadErrorCause(null), setReadError(false));
  Promise.all([requestJSON(url,{skipCache:true}),locationParty?Promise.resolve([]):requestJSON('/shipping-requests/presets'+buildQueryString({orgId,customerId:scopeCustomerId,kind:'PARTY'}),{skipCache:true})]).then(([locations,parties])=>{if(live)setRows([...locations,...parties.filter(row=>row.data?.address?.trim()).map(row=>({...row,id:'party:'+row.id,label:row.data.name||row.label,registered:true}))]);}).catch((noticeFailure)=>live&&(setNoticeReadErrorCause(noticeFailure), setReadError(true))).finally(()=>live&&setLoading(false));
  return()=>{live=false;};
 },[url,reload,scopeCustomerId]);
 useEffect(()=>{
  if(JSON.stringify(edit)!==JSON.stringify(initial))return;
  const saved=rows.find(row=>!row.registered&&addressChoiceKey({...row.data,label:row.label})===addressChoiceKey(initial));
  if(saved){const next={...record(saved),selectionKey:'current-location'};baseline.current=JSON.stringify(next);setEdit(next);}
 },[rows]);
 const leave=async()=>!blocked&&(!dirty||await dialogs.confirm(t.discard,{purpose:'discard'}));
 const open=async row=>{
  if(!await leave())return;
  const next=row?.source?{...record(row.source),selectionKey:row.id}:row?.current?initial:row?.registered?{id:crypto.randomUUID(),selectionKey:row.id,...addressValue({...row.data,label:row.label})}:row?record(row):{id:crypto.randomUUID(),...addressValue()};
  baseline.current=JSON.stringify(next);setEdit(next);(setNoticeSaveErrorCause(null), setSaveError(false));
 };
 const mutate=async(remove=false)=>{
  if(lock.current||disabled)return;
  if(remove&&!pending.current&&!await dialogs.confirm(t.deleteConfirm))return;
  lock.current=true;setBusy(true);(setNoticeSaveErrorCause(null), setSaveError(false));
  try{
   const resolvedId=scopeCustomerId||await resolveCustomer?.();if(!resolvedId)throw new Error('SHIPPING_CUSTOMER_REQUIRED');if(!scopeCustomerId)setScopeCustomerId(resolvedId);
   pending.current=pending.current||{remove,path:remove?'/'+edit.id:'',method:remove?'DELETE':'POST',body:JSON.stringify(remove?{customerId:resolvedId,version:edit.version}:{id:edit.id,version:edit.version,customerId:resolvedId,kind:'LOCATION',label:edit.label,...(locationOwner?{locationOwner}:{}),data:{address:edit.address,contactName:edit.contactName,phone:edit.phone,...(edit.country?{country:edit.country}:{})}})};
   const work=pending.current;
   const saved=await requestJSON('/shipping-requests/presets'+work.path+buildQueryString({orgId}),{method:work.method,body:work.body});
   pending.current=null;
   if(alive.current){
    const next=work.remove?{id:crypto.randomUUID(),...addressValue(edit)}:record(saved);
    baseline.current=JSON.stringify(next);setEdit(next);setUncertain(false);setReload(v=>v+1);showNotification(t.saved,'success');
   }
  }catch(e){const unknown=!isDefinitiveRequestError(e);if(!unknown)pending.current=null;if(alive.current){setUncertain(unknown);(setNoticeSaveErrorCause(e), setSaveError(true));}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 };
 const candidate=locationParty||registeredParty;
 const registered=candidate?.address?.trim()?{id:'registered-party',label:candidate.name,data:addressValue({...candidate,label:candidate.name}),registered:true}:null;
 const pinned=initial.address?{id:'current-location',label:initial.label||initial.address,data:addressValue(initial),current:true}:null;
 const filtered=addressChoices([...(pinned?[pinned]:[]),...[...(registered?[registered]:[]),...rows].filter(row=>[row.label,row.data.country,row.data.address,row.data.contactName,row.data.phone].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))]);
 const duplicate=rows.some(row=>addressChoiceKey({...row.data,label:row.label})===addressChoiceKey(edit));
 const apply=()=>{onLoad(addressValue(edit));onClose();};
 return <ListDetailDialog open onClose={async()=>{if(await leave())onClose();}} data-testid={testId} aria-label={title||t.savedAddresses} title={[title||t.savedAddresses,locationParty?.name].filter(Boolean).join(' · ')} contentRef={content} contentProps={{tabIndex:-1}}
  onNew={()=>open()} newLabel={t.newAddress} newDisabled={blocked}
  tools={<>{!scopeCustomerId&&!resolveCustomer&&<Alert severity="info">{t.chooseCustomer}</Alert>}{locationLookup?.(place=>setEdit({id:crypto.randomUUID(),label:place,address:place,contactName:'',phone:''}),blocked)}</>}
  search={<SearchInput sx={{width:'100%'}} label={t.addressSearch} autoComplete="off" value={query} disabled={blocked||!scopeCustomerId&&!resolveCustomer} onChange={event=>setQuery(event.target.value)}/>}
  layoutProps={{'data-address-workspace':true}} listProps={{'data-address-list':true}} detailProps={{'data-address-detail':true}}
  list={<DialogRecordList errorCause={noticeReadErrorCause} rows={filtered} columns={[{key:'name',label:personLabel||t.addressTitle,value:row=>row.label,width:'40%'},{key:'address',label:t.savedAddress,value:row=>row.data.address}]} selectedKey={edit.selectionKey||null} onSelect={open} previewDisabled={dirty} disabled={blocked} loading={loading} error={readError} loaded={!!scopeCustomerId||!!resolveCustomer} onRetry={blocked?undefined:()=>setReload(v=>v+1)} languageCode={languageCode}/>}
  frameDetail detailTitle={edit.version!=null?t.editAddress:edit.selectionKey==='registered-party'?t.registeredAddress:t.addressHeading} detail={<Stack spacing={2}>
   {edit.address.length>160&&<Alert severity="error">{t.routeAddressTooLong}</Alert>}
   {!englishValid&&<Alert severity="error">{shippingEnglishText[languageCode]||shippingEnglishText.en}</Alert>}
   {saveError&&<Alert cause={noticeSaveErrorCause} languageCode={languageCode} severity="error">{t.failed}</Alert>}
   <ShippingAddressFields value={edit} onChange={setEdit} t={t} languageCode={languageCode} disabled={blocked} personLabel={personLabel}/>
  </Stack>}
  detailFooter={<DialogRecordActions onDelete={edit.version!=null?()=>mutate(true):undefined} deleteLabel={t.deleteAddress} deleteDisabled={blocked} busy={busy} onSave={()=>mutate()} saveLabel={uncertain?t.retry:edit.version!=null?t.saveAddress:edit.selectionKey==='registered-party'?t.saveRegisteredAddress:t.addToAddressBook} saveDisabled={disabled||!uncertain&&(!scopeCustomerId&&!resolveCustomer||loading||readError||!edit.label.trim()||!addressValid||!!edit.version&&!dirty||!edit.version&&duplicate)}/>}
  actions={<PageActions secondary={<Button disabled={blocked} onClick={async()=>{if(await leave())onClose();}}>{t.close}</Button>} primary={<Button variant="contained" disabled={blocked||!addressValid} onClick={apply}>{t.applyLocation}</Button>}/>}/>
 ;
}
