import ApprovalReasonField,{needsApprovalReason,approvalSelectionWithReason} from './ApprovalReasonField';
import MaterialMeasureFields from './MaterialMeasureFields';
import ReadOnlyField from './ReadOnlyField';
import {requiresMaterialMeasure,validWinding,validBundle,materialConversionError,usesLegacyWinding} from '../constants/materialConversion';
import {explainUserNotice} from '../utils/userNotice';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,LinearProgress,Stack,TextField,Typography} from '@mui/material';
import Autocomplete from './SearchableSelect';
import ExpenseLookupField from './ExpenseLookupField';
import AppNotice from './AppNotice';
import ApprovalPersonSelect from './ApprovalPersonSelect';
import SaveButton from './SaveButton';
import DialogDetailPanel from './DialogDetailPanel';
import {documentInputKeyDown} from '../utils/documentKeyboard.mjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {materialRepresentativeUnitText,materialItemName,materialItemText} from '../constants/materialItems';
import {materialVariantManagementText,variantManagementError} from '../constants/materialVariantManagement';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {titleCaseWords} from '../utils/humanTextCase.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {windingError} from '../constants/materialWinding';
const normalized=value=>titleCaseWords(String(value||'').normalize('NFKC').trim());

// The same fields and save request serve inline creation and existing-item edits.
export default function MaterialVariantForm({orgId,baseId,row,defaultOwnerId,languageCode,onSaved,onCancel,guard,onGuardChange,onValuesChange}){
 const t=materialItemText[languageCode]||materialItemText.en,m=materialVariantManagementText[languageCode]||materialVariantManagementText.en;
 const [requestReason,setRequestReason]=useState('');
 const [approval,setApproval]=useState(null),[approvalSelection,setApprovalSelection]=useState({});
 const [options,setOptions]=useState(null),[attributes,setAttributes]=useState(null),[reload,setReload]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [owner,setOwner]=useState(row?.attributes.owner||null),[typeText,setTypeText]=useState(materialItemName(row?.attributes.type,languageCode)),[color,setColor]=useState(row?.attributes.color||null);
 const [winding,setWinding]=useState(row?.attributes.winding||null),[bundle,setBundle]=useState(row?.attributes.bundle||null);
 const [selectedUnitId,setSelectedUnitId]=useState(row?.unit?.id??null);
 const representativeRegistration=!row&&Boolean(options?.reportingUnit);
 const effectiveUnitId=selectedUnitId??(representativeRegistration?options.reportingUnit.id:options?.master?.unitId);
 const selectedMaster=options?.masters?.find(master=>master.unitId===effectiveUnitId)||options?.master;
 const unit=representativeRegistration?options.reportingUnit:options?.units?.find(unit=>unit.id===(selectedUnitId??selectedMaster?.unitId))||(row?.unit?.id===selectedUnitId?row.unit:null)||selectedMaster?.data?.unit,unitChanged=Boolean(row&&selectedUnitId!==row.unit?.id),canEditMeasure=!row?.used||unitChanged,requiresWinding=usesLegacyWinding(unit,winding,bundle);
 const windingOptions=(options?.windingOptions||[]).filter(option=>option.unitId===unit?.id).map(option=>requiresWinding?option.winding:option.bundle||option.winding).filter(Boolean);
 const initial=useRef(JSON.stringify([owner,typeText,color,winding,bundle])),defaultOwnerInitialized=useRef(false),pending=useRef(null),createdType=useRef(null),clientKey=useRef(crypto.randomUUID()),live=useRef(true),lock=useRef(false);
 const changed=Boolean(requestReason)||JSON.stringify([owner,typeText,color,winding,bundle])!==initial.current||selectedUnitId!==(row?.unit?.id??null)||Object.keys(approvalSelection).length>0,readOnly=row?.editable===false;
 const locked=busy||Boolean(pending.current),isLocked=locked||readOnly;
 if(guard)guard.current={dirty:changed,locked};
 useUnsavedChanges(changed);
 useEffect(()=>{onGuardChange?.({dirty:changed,locked});},[changed,locked,onGuardChange]);
 useEffect(()=>{onValuesChange?.({typeText,ownerId:owner?.id});},[typeText,owner?.id,onValuesChange]);
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(guard)guard.current={dirty:false,locked:false};};},[guard]);
 useEffect(()=>{let active=true;setError('');setOptions(null);setAttributes(null);
  Promise.all([requestJSON('/material-items/variant-options'+buildQueryString({orgId,baseId}),{skipCache:true}),requestJSON('/code-item-options'+buildQueryString({orgId,baseId,context:'MATERIAL'}),{skipCache:true})]).then(([data,attrs])=>{if(active){
   if(!row&&defaultOwnerId&&!defaultOwnerInitialized.current){
    defaultOwnerInitialized.current=true;
    const ownCompany=attrs.owners.find(value=>value.id===defaultOwnerId);
    if(ownCompany&&!owner){
     if(initial.current===JSON.stringify([owner,typeText,color,winding,bundle]))initial.current=JSON.stringify([ownCompany,typeText,color,winding,bundle]);
     setOwner(current=>current||ownCompany);
    }
   }
   setOptions(data);setAttributes(attrs);
  }}).catch((noticeFailure)=>{if(active)setError(explainUserNotice(noticeFailure, m.failed, languageCode));});
  return()=>{active=false;};
 },[orgId,baseId,reload,m.failed]);
 useEffect(()=>{if(row)return;let active=true;setApproval(null);requestJSON('/material-items/registration-preview'+buildQueryString({orgId,selection:JSON.stringify(approvalSelection)}),{skipCache:true}).then(data=>{if(active)setApproval(data);}).catch(e=>{if(active)setError(explainUserNotice(e,m.failed,languageCode));});return()=>{active=false;};},[orgId,row,approvalSelection,reload]);
 const typeEnabled=options?.fields.type!=='HIDDEN';
 const invalid=!row&&needsApprovalReason(approval)&&!requestReason.trim()||(!row&&(!approval||!approval.complete))||!options||!attributes||!unit||!owner?.id||options.fields.type==='REQUIRED'&&!typeText.trim()||options?.fields.color==='REQUIRED'&&!color&&(!row?.used||unitChanged)||(requiresWinding&&canEditMeasure&&!validWinding(winding)||requiresMaterialMeasure(unit,options?.reportingUnit)&&!requiresWinding&&canEditMeasure&&!validBundle(bundle));
 const save=async()=>{
  if(readOnly||lock.current||!pending.current&&invalid)return;
  lock.current=true;if(guard)guard.current.locked=true;setBusy(true);setError('');
  try{
   if(!pending.current){
    let typeId=row?.attributes.type?.id??null;
    if(row&&typeEnabled&&typeText!==materialItemName(row.attributes.type,languageCode)){
     const text=typeText.trim(),existing=(attributes.types||[]).find(value=>['nameEn','nameKo','nameVi'].some(key=>normalized(value[key])===normalized(text)));
     let type=text?(existing||createdType.current):null;
     if(text&&!type){type=await requestJSON('/code-item-types'+buildQueryString({orgId,context:'MATERIAL'}),{method:'POST',body:JSON.stringify({baseId,nameEn:text,nameKo:text,nameVi:text})});createdType.current=type;}
     if(!live.current)return;typeId=type?.id??null;
    }
    pending.current={...(!row?{typeText:typeText.trim(),approvalRevision:approval.policy.revision,approvalSelection:approvalSelectionWithReason(approval,requestReason)}:{}),clientKey:clientKey.current,baseId,masterId:row?.masterId||selectedMaster.id,unitId:unit.id,revision:row?.revision,ownerId:owner.id,typeId,colorId:color?.id??null,...(requiresWinding&&canEditMeasure&&winding?{winding}:{}),...(requiresMaterialMeasure(unit,options?.reportingUnit)&&!requiresWinding&&canEditMeasure&&bundle?{bundle}:{})};
   }
   const saved=await requestJSON('/material-items/variants'+(row?'/'+row.id:'')+buildQueryString({orgId}),{method:row?'PUT':'POST',body:JSON.stringify(pending.current)});
   if(live.current){pending.current=null;if(guard)guard.current={dirty:false,locked:false};onSaved(saved);}
  }catch(e){if(live.current){if(isDefinitiveRequestError(e))pending.current=null;setError(explainUserNotice(e, materialConversionError(e,languageCode,windingError(e,languageCode,variantManagementError(e,m))), languageCode));}}
  finally{lock.current=false;if(live.current){if(guard)guard.current.locked=Boolean(pending.current);setBusy(false);}}
 };
 const actions=<Stack direction="row" spacing={1} justifyContent="flex-end"><Button disabled={locked} onClick={onCancel}>{t.cancel}</Button>{!readOnly&&<SaveButton type="submit" loading={busy} disabled={busy||!pending.current&&(invalid||Boolean(row&&!changed))}>{pending.current&&error?t.retry:t.save}</SaveButton>}</Stack>;
 return <DialogDetailPanel component="form" data-material-item-form data-document-keyboard onKeyDown={documentInputKeyDown} noValidate onSubmit={event=>{event.preventDefault();event.stopPropagation();save();}} sx={{flexShrink:0,maxHeight:'none'}} contentProps={{sx:{p:2}}} footer={actions}>
  <Stack spacing={2}>
   {error&&<AppNotice severity="error" action={!options||!attributes||!row&&!approval?<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>:undefined}>{error}</AppNotice>}
   {!options&&!error&&<LinearProgress/>}
  {!row&&needsApprovalReason(approval)&&<ApprovalReasonField languageCode={languageCode} value={requestReason} onChange={setRequestReason} disabled={isLocked}/>}
   {!row&&approval?.stages.map((stage,index)=><ApprovalPersonSelect key={stage.key} languageCode={languageCode} disabled={isLocked} options={stage.candidates} value={stage.candidates.find(p=>p.id===stage.employeeId)||null} getOptionLabel={p=>p.name||''} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,person)=>setApprovalSelection(current=>({...current,[stage.key+'EmployeeId']:person?.id??null}))} textFieldProps={{label:(languageCode==='ko'?'\uacb0\uc7ac\uc790':languageCode==='vi'?'Ng\u01b0\u1eddi duy\u1ec7t':'Approver')+' '+(index+1)}}/>)}
   <Box data-material-attribute-fields sx={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:1.5,alignItems:'start',pt:.5,'& > *':{minWidth:0}}}>
    {attributes&&<ExpenseLookupField label={t.owner} required options={attributes.owners} value={owner} onChange={setOwner} disabled={isLocked} helperText={languageCode==='ko'?'자사 구매 자재는 현재 회사, 고객이 맡긴 자재는 해당 고객 회사를 선택하세요.':languageCode==='vi'?'Chọn công ty hiện tại cho vật tư tự mua; chọn công ty khách hàng cho vật tư khách giao.':'Choose the current company for your own purchases, or the customer company for customer-supplied materials.'} languageCode={languageCode} getCode={value=>value.code} getOptionLabel={value=>value[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||value.name||''} columns={[{key:'code',label:t.code,value:value=>value.code},{key:'name',label:t.owner,value:value=>value.name}]}/>}
    {options&&typeEnabled&&<Autocomplete freeSolo disabled={isLocked||!attributes} options={[...(attributes?.types||[]),...(attributes?.sharedTypes||[])]} getOptionLabel={value=>typeof value==='string'?value:materialItemName(value,languageCode)} inputValue={typeText} onInputChange={(_,value)=>{createdType.current=null;setTypeText(value);}} onChange={(_,value)=>{createdType.current=null;setTypeText(typeof value==='string'?value:materialItemName(value,languageCode));}} renderInput={params=><TextField {...params} label={t.variant} required={options.fields.type==='REQUIRED'} slotProps={{htmlInput:{...params.inputProps,maxLength:100}}}/>}/>}
    {options&&options.fields.color!=='HIDDEN'&&<ExpenseLookupField label={t.color} required={options.fields.color==='REQUIRED'} disabled={isLocked} options={options.colors||[]} value={color} onChange={setColor} languageCode={languageCode} getCode={value=>value.code} getOptionLabel={value=>[value.code,materialItemName(value,languageCode)].filter(Boolean).join(' / ')} columns={[{key:'code',label:t.code,value:value=>value.code},{key:'name',label:t.color,value:value=>materialItemName(value,languageCode)}]}/>}
    {representativeRegistration?<ReadOnlyField data-material-representative-unit label={materialRepresentativeUnitText[languageCode]||materialRepresentativeUnitText.en} value={materialItemName(options.reportingUnit,languageCode)}/>:<ExpenseLookupField label={t.unit} required options={options?.units||(options?.masters||[]).map(master=>master.data.unit)} value={unit||null} onChange={next=>{if(next?.id!==unit?.id){setSelectedUnitId(next?.id??null);setWinding(next?.id===row?.unit?.id?row?.attributes.winding||null:null);setBundle(next?.id===row?.unit?.id?row?.attributes.bundle||null:null);}}} disabled={isLocked} languageCode={languageCode} getCode={value=>value.code} getOptionLabel={value=>materialItemName(value,languageCode)} columns={[{key:'unit',label:t.unit,value:value=>materialItemName(value,languageCode)}]}/>}
    {unitChanged&&<Typography variant="body2" color="text.secondary" sx={{gridColumn:'1 / -1'}}>{languageCode==='ko'?'새 단위는 이후 선택할 품목에 적용합니다. 기존 문서와 입출고 수량은 원래 단위로 보존합니다.':languageCode==='vi'?'Đơn vị mới áp dụng cho mặt hàng được chọn từ nay. Chứng từ và số lượng nhập xuất trước đây giữ nguyên đơn vị gốc.':'The new unit applies to future item selections. Existing documents and stock movement quantities keep their original units.'}</Typography>}
    {(requiresWinding||requiresMaterialMeasure(unit,options?.reportingUnit))&&<Box sx={{gridColumn:'1 / -1'}}><MaterialMeasureFields expanded={unitChanged} unit={unit} winding={winding} bundle={bundle} onWindingChange={setWinding} onBundleChange={setBundle} units={options?.measureUnits||[]} reportingUnit={options?.reportingUnit} presets={windingOptions} disabled={isLocked||!canEditMeasure} languageCode={languageCode}/></Box>}
   </Box>
  </Stack>
 </DialogDetailPanel>;
}
