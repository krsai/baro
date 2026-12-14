import Dialog from './AppDialog';
import React,{useEffect,useState,useRef} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Stack} from '@mui/material';
import ExpenseLookupField from './ExpenseLookupField';
import ReadOnlyField from './ReadOnlyField';
import LocalizedNameFields from './LocalizedNameFields';
import AppNotice from './AppNotice';
import {ITEM_ATTRIBUTE_TEXT} from '../constants/itemAttributes';
import {materialItemText} from '../constants/materialItems';
import {serviceName} from './OutsourcingServiceDialog';
import {requestJSON,buildQueryString} from '../utils/apiClient';

export default function CodeItemAttributeFields({line,code,orgId,languageCode,disabled,onChange,onBusyChange,validationAttempt,context}){
 const labels=ITEM_ATTRIBUTE_TEXT[languageCode]||ITEM_ATTRIBUTE_TEXT.en;
 const material=materialItemText[languageCode]||materialItemText.en;
 const t=context==='MATERIAL'?{...labels,type:material.variant,addType:material.addVariant}:labels;
 const [options,setOptions]=useState(null),[failed,setFailed]=useState(false),[reload,setReload]=useState(0),[draft,setDraft]=useState(null),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState(false);
 const [noticeFailedCause,setNoticeFailedCause]=useState(null);
 const [noticeSaveErrorCause,setNoticeSaveErrorCause]=useState(null);
 const fields=['owner','customer','type'].filter(key=>(code.base?.attributeInputs?.[key]??'HIDDEN')!=='HIDDEN'||line[key==='owner'?'itemOwnerOrgId':key==='customer'?'itemCustomerId':'itemTypeId']);
 const editableFields=fields.filter(key=>(code.base?.attributeInputs?.[key]??'HIDDEN')!=='HIDDEN');
 const baseId=code.baseId;
 const scope=useRef({key:'',mounted:true});scope.current.key=String(orgId)+':'+baseId;
 useEffect(()=>{scope.current.mounted=true;return()=>{scope.current.mounted=false;};},[]);
 useEffect(()=>{
  let alive=true;setOptions(null);(setNoticeFailedCause(null), setFailed(false));setDraft(null);(setNoticeSaveErrorCause(null), setSaveError(false));setSaving(false);
  if(!editableFields.length||disabled){onBusyChange(false);return()=>{alive=false;};}
  onBusyChange(true);
  requestJSON(`/code-item-options${buildQueryString({orgId,baseId,context})}`,{skipCache:true}).then(data=>{if(alive){setOptions(data);onBusyChange(false);}}).catch((noticeFailure)=>{if(alive){(setNoticeFailedCause(noticeFailure), setFailed(true));onBusyChange(true);}});
  return()=>{alive=false;onBusyChange(false);};
 },[orgId,baseId,context,reload,disabled,Boolean(editableFields.length),onBusyChange]);
 const save=async()=>{
  const savingScope=scope.current.key;
  setSaving(true);(setNoticeSaveErrorCause(null), setSaveError(false));
  try{const type=await requestJSON(`/code-item-types${buildQueryString({orgId,context})}`,{method:'POST',body:JSON.stringify({...draft,baseId})});if(!scope.current.mounted||scope.current.key!==savingScope)return;setOptions(previous=>({...previous,types:[...(previous?.types||[]).filter(row=>row.id!==type.id),type]}));onChange(line.key,{itemTypeId:type.id,itemAttributeSnapshot:{...line.itemAttributeSnapshot,type}});setDraft(null);}
  catch (noticeFailure){if(scope.current.mounted&&scope.current.key===savingScope)(setNoticeSaveErrorCause(noticeFailure), setSaveError(true));}finally{if(scope.current.mounted&&scope.current.key===savingScope)setSaving(false);}
 };
 return <>
 {fields.map(key=>{
  const field=key==='owner'?'itemOwnerOrgId':key==='customer'?'itemCustomerId':'itemTypeId',required=code.base?.attributeInputs?.[key]==='REQUIRED';
  const rows=options?.[key==='owner'?'owners':key==='customer'?'customers':'types']||[],stored=key==='owner'?line.itemOwnerSnapshot:line.itemAttributeSnapshot?.[key];
  const display=row=>key!=='type'?(row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||''):serviceName(row,languageCode);
  if((code.base?.attributeInputs?.[key]??'HIDDEN')==='HIDDEN')return <ReadOnlyField key={key} label={t[key]} value={display(stored)||display(rows.find(row=>row.id===line[field]))||String(line[field])}/>;
  return <Stack key={key} spacing={.5} direction={context==='MATERIAL'&&key==='type'?{xs:'column',sm:'row'}:'column'} alignItems={context==='MATERIAL'&&key==='type'?{sm:'center'}:undefined} sx={context==='MATERIAL'?{'& > .MuiStack-root':{flex:1,minWidth:0}}:undefined}><ExpenseLookupField label={t[key]} required={required} error={validationAttempt>0&&required&&!line[field]} disabled={disabled||!options||failed||saving} languageCode={languageCode} options={rows} value={rows.find(row=>row.id===line[field])||(stored?.id===line[field]?stored:null)} getOptionLabel={display} columns={[...(key!=='type'?[{key:'code',label:t.code,value:row=>row.code}]:[]),{key:'name',label:t[key],value:display}]} onChange={row=>onChange(line.key,{[field]:row?.id||null,...(key==='owner'?{itemOwnerSnapshot:row}:{itemAttributeSnapshot:{...line.itemAttributeSnapshot,[key]:row}})})}/>{key==='type'&&!disabled&&<Button size="small" sx={{flexShrink:0,alignSelf:{xs:'flex-end',sm:'center'}}} disabled={!options||failed||saving} onClick={()=>{setDraft({nameEn:'',nameKo:'',nameVi:''});(setNoticeSaveErrorCause(null), setSaveError(false));}}>{t.addType}</Button>}</Stack>;
 })}
 {failed&&<AppNotice cause={noticeFailedCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.loadError}</AppNotice>}
 <Dialog open={Boolean(draft)} onClose={()=>!saving&&setDraft(null)} fullWidth maxWidth="sm"><DialogTitle>{t.addType}</DialogTitle><DialogContent>{saveError&&<AppNotice cause={noticeSaveErrorCause} languageCode={languageCode} severity="error">{t.saveError}</AppNotice>}<LocalizedNameFields required value={draft} onChange={(key,value)=>setDraft(previous=>({...previous,[key]:value}))} languageCode={languageCode} disabled={saving}/></DialogContent><DialogActions><Button disabled={saving} onClick={()=>setDraft(null)}>{t.cancel}</Button><Button variant="contained" disabled={saving||![draft?.nameEn,draft?.nameKo,draft?.nameVi].every(value=>value?.trim())} onClick={save}>{t.save}</Button></DialogActions></Dialog>
 </>;
}
