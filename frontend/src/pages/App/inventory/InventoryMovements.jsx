import ApprovalReasonField,{needsApprovalReason,approvalSelectionWithReason} from '../../../components/ApprovalReasonField';
import {isDrafterOnlyApproval} from '../../../utils/drafterOnlyApproval.mjs';
import MaterialDocumentUnit from '../../../components/MaterialDocumentUnit';
import EvidenceInputAction from '../../../components/EvidenceInputAction';
import LookupSearchDialog from '../../../components/LookupSearchDialog';
import {usesLegacyWinding,requiresMaterialMeasure,validWinding,validBundle,materialConversionText,materialConversionError,bundleSpecLabel} from '../../../constants/materialConversion';
import InventoryUpdateDialog from './InventoryUpdateDialog';
import {explainUserNotice} from '../../../utils/userNotice';
import NumericTextField from '../../../components/NumericTextField';
import {ApprovalDialogTitle} from '../../../components/ApprovalDialogLayout';
import MaterialItemDialog from '../../../components/MaterialItemDialog';
import LookupInput from '../../../components/LookupInput';
import useMaterialRegistrationAccess from '../../../hooks/useMaterialRegistrationAccess';
import {isDefinitiveRequestError} from '../../../utils/requestFailure.mjs';
import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {inventoryColorText} from '../../../constants/inventoryColors';
import StockColorDialog from '../../../components/StockColorDialog';
import Dialog from '../../../components/AppDialog';
import TableStatusRow from '../../../components/TableStatusRow';
import AppPageContainer from '../../../components/AppPageContainer';
import PageContentStack from '../../../components/PageContentStack';
import DocumentEntryHeader from '../../../components/DocumentEntryHeader';
import ApprovalLineSummary from '../../../components/ApprovalLineSummary';
import CustomDatePicker from '../../../components/CustomDatePicker';
import {approvalBandText} from '../../../constants/approvalBands';
import {inventoryApprovalText,inventoryApprovalError} from '../../../constants/inventoryApproval';
import ApprovalStageFlow from '../../../components/ApprovalStageFlow';
import {usePageDialogs} from '../../../components/PageDialogProvider';
import InventoryApprovalPanel,{InventoryDeleteDialog} from './InventoryApprovalPanel';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,DialogActions,DialogContent,LinearProgress,MenuItem,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';

import {useLocation,useNavigate} from 'react-router-dom';
import {useAuth} from '../../../context/AuthContext';
import {useLanguage} from '../../../context/LanguageContext';
import {useAppActions} from '../../../context/AppContext';
import ExpenseLookupField from '../../../components/ExpenseLookupField';
import SaveButton from '../../../components/SaveButton';
import AppNotice from '../../../components/AppNotice';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../../utils/apiClient';
import {emitWorkspaceDataChanged} from '../../../utils/workspaceDataEvents';
import {materialUnitLabel,materialItemName,materialItemText} from '../../../constants/materialItems';
import {inventoryEntryText} from '../../../constants/inventoryEntry';
import {isWindingUnit,validWindingLength,windingSpecLabel,windingTotalMeters} from '../../../utils/materialWinding.mjs';
import {materialWindingText,windingError} from '../../../constants/materialWinding';

const labels={
 ko:['\uc785\uace0','\ucd9c\uace0','\uac1c\ubcc4 \ud488\ubaa9','\uc0c8 \ud488\ubaa9 \ub4f1\ub85d','\uc18c\uc720\uc790','\ud0c0\uc785','\uc218\ub7c9','\ucc98\ub9ac\uc77c','\uba54\ubaa8','\uc800\uc7a5\ud588\uc2b5\ub2c8\ub2e4.','\uc785\ucd9c\uace0 \uc720\ud615'],
 en:['Receipt','Issue','Stock item','Register new item','Owner','Type','Quantity','Date','Remark','Movement saved.','Movement type'],
 vi:['Nh\u1eadp kho','Xu\u1ea5t kho','M\u1eb7t h\u00e0ng','\u0110\u0103ng k\u00fd m\u1eb7t h\u00e0ng m\u1edbi','Ch\u1ee7 s\u1edf h\u1eefu','Lo\u1ea1i','S\u1ed1 l\u01b0\u1ee3ng','Ng\u00e0y','Ghi ch\u00fa','\u0110\u00e3 l\u01b0u.','Lo\u1ea1i giao d\u1ecbch'],
};
const masterLabels={ko:'자재',en:'Material',vi:'Vật tư'};
const axes=['length','width','height'];
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const ownerName=(row,language)=>materialItemName(row,language)||row?.name||'';
const quantityText=value=>{
 const [whole,fraction='']=value.split('.');
 const decimals=fraction.replace(/0+$/,'');
 return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(decimals?'.'+decimals:'');
};
const variantName=(data,language)=>[ownerName(data.owner,language),materialItemName(data.type,language),data.color?.code,axes.map(axis=>data.dimensions?.[axis]).filter(Boolean).join(' \u00d7 '),windingSpecLabel(data),bundleSpecLabel({bundle:data.bundle},language)].filter(Boolean).join(' \u00b7 ');
const request=(path,orgId,options)=>requestJSON('/inventory-entry'+path+buildQueryString({orgId}),{skipCache:true,...options});
const lookup=(label,options,value,onChange,languageCode,getOptionLabel,props={})=><ExpenseLookupField label={label} options={options} value={value} onChange={onChange} languageCode={languageCode} getOptionLabel={getOptionLabel} columns={[{key:'name',label,value:getOptionLabel}]} {...props}/>;

export function InventoryEntry({onClose,onSaved}){
 const {activeOrgId}=useAuth();
 return <MovementForm key={activeOrgId} orgId={activeOrgId} onClose={onClose} onSaved={onSaved}/>;
}

function MovementForm({orgId,onClose,onSaved}){
 const canRegister=useMaterialRegistrationAccess(orgId);
 const [itemDialog,setItemDialog]=useState(null);
 const {languageCode}=useLanguage(),{showNotification,navigateToPath}=useAppActions(),navigate=useNavigate(),dialogs=usePageDialogs();
 const a=inventoryApprovalText[languageCode]||inventoryApprovalText.en;
 const [requestReason,setRequestReason]=useState('');
 const [approval,setApproval]=useState(null),[approvalSelection,setApprovalSelection]=useState({}),[approvalOpen,setApprovalOpen]=useState(false),[approvalOnly,setApprovalOnly]=useState(false);
 const t=materialItemText[languageCode]||materialItemText.en,e=inventoryEntryText[languageCode]||inventoryEntryText.en;
 const w=materialWindingText[languageCode]||materialWindingText.en;
 const [receipt,issue,itemLabel,add,ownerLabel,typeLabel,qty,dateLabel,remarkLabel,saved,directionLabel]=labels[languageCode]||labels.en;
 const [items,setItems]=useState(null),[employees,setEmployees]=useState(null),[user,setUser]=useState(null),[selectedItem,setSelectedItem]=useState(null);
 const [selectedUnit,setSelectedUnit]=useState(null),[winding,setWinding]=useState(null),[bundle,setBundle]=useState(null);
 const master=selectedItem?{id:selectedItem.masterId,data:{...selectedItem.master,unit:selectedUnit||selectedItem.master.unit}}:null,variant=selectedItem;
 const [stockOptions,setStockOptions]=useState(null),[color,setColor]=useState(null),[colorError,setColorError]=useState(false),[colorReload,setColorReload]=useState(0);
 const [noticeColorErrorCause,setNoticeColorErrorCause]=useState(null);
 const colorMode=selectedItem?.attributes.color?'HIDDEN':selectedItem?.materialSettings?.masterInputs?.color??selectedItem?.materialSettings?.colorInput??'HIDDEN';
 useEffect(()=>{setSelectedUnit(selectedItem?.master.unit||null);setWinding(selectedItem?.attributes.winding||null);setBundle(selectedItem?.attributes.bundle||null);setColor(selectedItem?.attributes.color||null);},[selectedItem?.id]);
 useEffect(()=>{let active=true;setStockOptions(null);(setNoticeColorErrorCause(null), setColorError(false));if(selectedItem)requestJSON('/inventory-entry/options'+buildQueryString({orgId,masterId:selectedItem.masterId}),{skipCache:true}).then(data=>{if(active)setStockOptions(data);}).catch((noticeFailure)=>{if(active)(setNoticeColorErrorCause(noticeFailure), setColorError(true));});return()=>{active=false;};},[selectedItem?.id,colorMode,orgId,colorReload]);
 const [direction,setDirection]=useState('IN'),[date,setDate]=useState(today),[quantity,setQuantity]=useState(''),[remark,setRemark]=useState('');
 const [links,setLinks]=useState([]),[selection,setSelection]=useState(null),[search,setSearch]=useState('');
 const [purchaseRows,setPurchaseRows]=useState(null),[purchaseError,setPurchaseError]=useState(''),[retry,setRetry]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const pending=useRef(null),locked=useRef(false),live=useRef(true);
 const initialUser=useRef(null),initialDate=useRef(date),dirty=Boolean(selectedItem||quantity||remark||direction!=='IN'||date!==initialDate.current||user&&user.id!==initialUser.current);
 const unitWidth=requiresMaterialMeasure(selectedUnit,stockOptions?.reportingUnit)?286:132;
 const entryWidth=824+unitWidth+(colorMode==='HIDDEN'?0:180);
 const canLink=direction==='IN'&&Number(variant?.attributes.owner?.id)===Number(orgId);
 const picking=selection!==null;
 useEffect(()=>{setLinks([]);setSelection(null);},[orgId,variant?.id,selectedUnit?.id,canLink]);
 useEffect(()=>{
  if(!picking||!canLink)return;
  let active=true;
  setPurchaseRows(null);setPurchaseError('');
  requestJSON('/inventory-entry/purchase-expenses'+buildQueryString({orgId,masterId:master.id,variantId:variant.id}),{skipCache:true})
   .then(rows=>{if(active)setPurchaseRows(rows);})
   .catch(error=>{if(active)setPurchaseError(explainUserNotice(error,t.failed,languageCode));});
  return()=>{active=false;};
 },[picking,canLink,master?.id,variant?.id,orgId,retry,t.failed]);
 const references=[...new Set(links.map(row=>row.managementNumber||row.requestId))];
 const isSelected=row=>selection?.some(item=>item.expenseItemId===row.expenseItemId);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useUnsavedChanges(dirty);
 const close=async()=>{if(busy||pending.current)return;if(!dirty||await dialogs.confirm('',{purpose:'discard'})){if(onClose)onClose();else if(navigateToPath)navigateToPath('/inventory/movements',{closeTabId:'/inventory/movements/new',skipUnsavedChangesCheck:true});else navigate('/inventory/movements');}};
 useEffect(()=>{let active=true;setApproval(null);setError('');requestJSON('/inventory-entry/approval-preview'+buildQueryString({orgId,selection:JSON.stringify(approvalSelection)}),{skipCache:true}).then(value=>{if(active)setApproval(value);}).catch(e=>{if(active)setError(explainUserNotice(e, inventoryApprovalError(e,a,t.failed), languageCode));});return()=>{active=false;};},[approvalOpen,orgId,reload,a,t.failed,approvalSelection]);
 useWorkspaceRefreshOnEvent({orgId,topics:['inventory-movements'],isBlocked:dirty||busy||approvalOpen,onRefresh:()=>setReload(n=>n+1)});
 useEffect(()=>{let active=true;setError('');setItems(null);setEmployees(null);Promise.all([request('/items',orgId),request('/employees',orgId)]).then(([rows,people])=>{if(!active)return;setItems(rows);setEmployees(people.employees);if(initialUser.current===null){initialUser.current=people.currentEmployeeId;setUser(people.employees.find(person=>person.id===people.currentEmployeeId)||null);}}).catch((noticeFailure)=>{if(active)setError(explainUserNotice(noticeFailure, t.failed, languageCode));});return()=>{active=false;};},[orgId,reload,t.failed]);
 const unavailable=busy||Boolean(pending.current),positive=/^\d{1,16}(\.\d{1,4})?$/;
 const validQuantity=positive.test(quantity)&&Number(quantity)>0;
 const missingWinding=Boolean(variant&&usesLegacyWinding(selectedUnit,winding,bundle)&&!validWinding(winding));
 const validVariant=Boolean(variant&&selectedUnit&&stockOptions&&(!stockOptions.units||stockOptions.units.some(unit=>unit.id===selectedUnit.id))&&!colorError&&!missingWinding&&(!requiresMaterialMeasure(selectedUnit,stockOptions?.reportingUnit)||usesLegacyWinding(selectedUnit,winding,bundle)||validBundle(bundle))&&(colorMode==='HIDDEN'||stockOptions&&!colorError&&(colorMode!=='REQUIRED'||color)));
 const save=async()=>{
  if(locked.current||!user||!master||!validQuantity||!validVariant||!approval||approval.stages.some(stage=>!stage.employeeId)||picking)return;
  locked.current=true;setBusy(true);setError('');
  const payload=pending.current||{clientKey:crypto.randomUUID(),masterId:master.id,unitId:selectedUnit?.id,...(usesLegacyWinding(selectedUnit,winding,bundle)&&winding?{winding}:{}),...(requiresMaterialMeasure(selectedUnit,stockOptions?.reportingUnit)&&!usesLegacyWinding(selectedUnit,winding,bundle)&&bundle?{bundle}:{}),variantId:variant?.id??null,variantRevision:variant?.revision,colorId:colorMode!=='HIDDEN'?color?.id??null:null,userEmployeeId:user.id,purchaseLinks:canLink?links.map(row=>({expenseItemId:row.expenseItemId,expenseRequestVersion:row.version})):[],approvalRevision:approval.policy.revision,approvalSelection:approvalSelectionWithReason(approval,requestReason),date,quantity:(direction==='OUT'?'-':'')+quantity,remark};
  pending.current=payload;
  try{
   await request('',orgId,{method:'POST',body:JSON.stringify(payload)});
   if(!live.current)return;
   pending.current=null;
   emitWorkspaceDataChanged({orgId,topics:['inventory-movements','inventory-stock']});
   showNotification(approval?.stages.length&&!approval.automatic?a.submitted:saved,'success');
   if(onSaved){onSaved();return;}
   if(navigateToPath)navigateToPath('/inventory/movements',{closeTabId:'/inventory/movements/new',skipUnsavedChangesCheck:true});
   else navigate('/inventory/movements');
  }catch(error){
   if(live.current){if(isDefinitiveRequestError(error))pending.current=null;setError(explainUserNotice(error, materialConversionError(error,languageCode,windingError(error,languageCode,error.message==='INVALID_INVENTORY_USER'?e.invalidUser:error.message==='VARIANT_CHANGED'?e.changedItem:inventoryApprovalError(error,a,t.failed))), languageCode));}
  }finally{locked.current=false;if(live.current)setBusy(false);}
 };
 const entryAttributes={...variant?.attributes,...(isWindingUnit(selectedUnit)?{winding:winding?{...winding,unit:stockOptions?.measureUnits?.find(unit=>unit.id===winding.unitId)||winding.unit}:null}:{}),...(requiresMaterialMeasure(selectedUnit,stockOptions?.reportingUnit)?{bundle:bundle?{...bundle,unit:stockOptions?.measureUnits?.find(unit=>unit.id===bundle.unitId)||bundle.unit}:null}:{})};
 const b=approvalBandText[languageCode]||approvalBandText.en;
 const canSave=Boolean(user&&items&&employees&&master&&validQuantity&&validVariant&&date&&!picking);
 const summary=[{key:'drafter',label:b.drafter,name:approval?.drafter?.name||'—',status:'drafter'},...(approval?.stages||[]).map((stage,index,all)=>({key:stage.key,label:index===all.length-1?b.final:b.middle,name:stage.name||b[stage.role]||'—',status:stage.employeeId?'draft':'unconfirmed'}))];
 return <AppPageContainer keyboardEntry title={a.register} titleActions={<Stack direction="row" spacing={1}><Button disabled={unavailable} onClick={close}>{a.cancel}</Button><SaveButton type="submit" form="inventory-entry-form" disabled={unavailable||!canSave}>{t.save}</SaveButton></Stack>}><PageContentStack>
  {error&&!approvalOpen&&<AppNotice severity="error" action={<Button onClick={()=>pending.current?save():(setError(''),setReload(n=>n+1))}>{t.retry}</Button>}>{error}</AppNotice>}
  <Box component="form" id="inventory-entry-form" noValidate onSubmit={event=>{event.preventDefault();if(!unavailable&&canSave){setApprovalOnly(false);if(!error&&isDrafterOnlyApproval({...approval,complete:Array.isArray(approval?.stages)&&approval.stages.every(stage=>!!stage.employeeId)}))void save();else setApprovalOpen(true);}}}><Paper variant="outlined" sx={{overflow:'hidden',borderRadius:2.5}}>
  <DocumentEntryHeader actions={canLink&&<EvidenceInputAction languageCode={languageCode} disabled={unavailable} registered={links.length>0}
    buttonLabel={references.length?e.link+' · '+references[0]+(references.length>1?' +'+(references.length-1):''):e.link}
    onDirect={()=>{setSearch('');setPurchaseRows(null);setPurchaseError('');setSelection(links);}}/>} approval={<ApprovalLineSummary cells={summary} languageCode={languageCode} label={a.settings} disabled={unavailable||!approval} onClick={()=>{setApprovalOnly(true);setApprovalOpen(true);}}/>}>
  <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
   <CustomDatePicker label={dateLabel} value={date} adapterLocale={languageCode} disabled={unavailable} slotProps={{textField:{fullWidth:true,size:'small'}}} onChange={(value,context)=>{if(value?.isValid()&&!context?.validationError)setDate(value.format('YYYY-MM-DD'));}}/>

  </Stack></DocumentEntryHeader>
  <Box sx={{p:2}}><Stack spacing={2}>
  {(!items||!employees)&&!error&&<LinearProgress/>}
  <TableContainer data-testid="inventory-entry-lines"><Table data-table-kind="entry" size="small" data-table-layout="wide" sx={{width:entryWidth,minWidth:entryWidth,tableLayout:'fixed','& th,& td':{px:1},'& .MuiFormControl-root':{minWidth:0}}}>
   <colgroup><col style={{width:192}}/><col style={{width:120}}/><col/>{colorMode!=='HIDDEN'&&<col style={{width:180}}/>}<col style={{width:124}}/><col style={{width:unitWidth}}/></colgroup>
   <TableHead><TableRow>{[e.user,e.direction,e.material,...(colorMode!=='HIDDEN'?[t.color]:[]),qty,t.unit].map((label,index)=><TableCell key={label} align={index===(colorMode!=='HIDDEN'?4:3)?'right':undefined}>{label}</TableCell>)}</TableRow></TableHead>
   <TableBody><TableRow>
    <TableCell>{lookup(e.user,employees||[],user,setUser,languageCode,row=>row.name||row.employeeNo||'',{hideLabel:true,required:true,disabled:unavailable||!employees,getCode:row=>row.employeeNo,columns:[{key:'code',label:e.employeeNo,value:row=>row.employeeNo},{key:'name',label:e.user,value:row=>row.name}]})}</TableCell>
    <TableCell><TextField id="inventory-entry-direction" select size="small" value={direction} slotProps={{select:{inputProps:{'aria-label':e.direction}}}} disabled={unavailable} onChange={e=>setDirection(e.target.value)} fullWidth><MenuItem value="IN">{receipt}</MenuItem><MenuItem value="OUT">{issue}</MenuItem></TextField></TableCell>
    <TableCell><LookupInput label={e.material} hideLabel required disabled={unavailable||!items} options={items||[]} value={selectedItem} onChange={setSelectedItem} onSearch={()=>setItemDialog({})} searchLabel={t.select} getCode={row=>row.master.baseSnapshot.code} getLabel={row=>[materialItemName(row.master,languageCode),variantName(row.attributes,languageCode)].filter(Boolean).join(' / ')}/></TableCell>
    {colorMode!=='HIDDEN'&&<TableCell><ExpenseLookupField label={t.color} hideLabel required={colorMode==='REQUIRED'} disabled={unavailable||!stockOptions} options={stockOptions?.colors||[]} value={color} onChange={setColor} languageCode={languageCode} getCode={row=>row.code} getOptionLabel={row=>[row.code,materialItemName(row,languageCode)].filter(Boolean).join(' / ')} columns={[{key:'code',label:t.code,value:row=>row.code},{key:'name',label:t.color,value:row=>materialItemName(row,languageCode)}]}/>{colorError&&<AppNotice cause={noticeColorErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setColorReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>}</TableCell>}
    <TableCell align="right"><NumericTextField required fullWidth size="small" value={quantity} disabled={unavailable} slotProps={{htmlInput:{inputMode:'decimal','aria-label':qty}}} onChange={event=>setQuantity(event.target.value)}/></TableCell>
    <TableCell><MaterialDocumentUnit line={{key:variant?.id,unitId:selectedUnit?.id,unit:selectedUnit,materialItemSnapshot:{...variant?.attributes,unitId:variant?.master.unit.id},materialMeasure:{winding,bundle}}}
     units={stockOptions?.units||[]} measureUnits={stockOptions?.measureUnits||[]} presets={stockOptions?.measurePresets||[]} reportingUnit={stockOptions?.reportingUnit}
     disabled={unavailable||!stockOptions} languageCode={languageCode} renderUnit={choose=>lookup(t.unit,stockOptions?.units||[selectedItem?.master.unit].filter(Boolean),selectedUnit,choose,languageCode,row=>materialItemName(row,languageCode),{hideLabel:true,required:true,disabled:unavailable||!stockOptions,getCode:row=>row.code})}
     onChange={({unit,materialMeasure})=>{setSelectedUnit(unit);setWinding(materialMeasure.winding);setBundle(materialMeasure.bundle);}}/>{colorError&&colorMode==='HIDDEN'&&<AppNotice cause={noticeColorErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setColorReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>}</TableCell>
   </TableRow></TableBody>
  </Table></TableContainer>
  {missingWinding&&!stockOptions?.measureUnits?.length&&<AppNotice severity="info" action={canRegister?<Button disabled={unavailable} onClick={()=>setItemDialog({startNew:true})}>{t.add}</Button>:undefined}>{w.legacy}</AppNotice>}
  {entryAttributes.winding?.lengthMeters&&isWindingUnit(selectedUnit)&&<Typography variant="body2">{windingSpecLabel(entryAttributes,materialItemName(master?.data.unit,languageCode))}{validQuantity?' · '+w.total+': '+windingTotalMeters(entryAttributes,quantity)+' m':''}</Typography>}
  {items?.length===0&&<AppNotice severity="info" action={canRegister?<Button disabled={unavailable} onClick={()=>setItemDialog({startNew:true})}>{t.add}</Button>:undefined}>{t.noItems}</AppNotice>}
  {picking&&<LookupSearchDialog open multiple languageCode={languageCode} title={e.link+' · '+a.purchase}
   query={search} onQueryChange={setSearch} onClose={()=>setSelection(null)} selected={selection}
   getOptionKey={row=>row.expenseItemId} getOptionDisabled={row=>selection.length>=50&&!isSelected(row)}
   options={purchaseRows||[]} loading={!purchaseRows&&!purchaseError}
   feedback={purchaseError?<AppNotice severity="error" action={<Button onClick={()=>setRetry(n=>n+1)}>{t.retry}</Button>}>{purchaseError}</AppNotice>:purchaseRows?.length===0?<Typography>{a.purchaseEmpty}</Typography>:undefined}
   columns={[{key:'number',label:a.purchase,value:row=>(row.managementNumber||row.requestId)+' / '+row.line},{key:'date',label:dateLabel,value:row=>row.requestDate},{key:'description',label:t.name,value:row=>row.description},{key:'quantity',label:qty,value:row=>row.quantity,align:'right'}]}
   onSelect={row=>setSelection(isSelected(row)?selection.filter(item=>item.expenseItemId!==row.expenseItemId):[...selection,row])}
   confirmLabel={!selection.length&&links.length?e.unlink:e.link+' ('+selection.length+')'} confirmDisabled={unavailable||!selection.length&&!links.length}
   onConfirm={()=>{setLinks(selection);setSelection(null);}}/>}
  </Stack></Box>
  <Box sx={{p:3,bgcolor:'grey.50',borderTop:1,borderColor:'divider'}}><TextField fullWidth size="small" label={e.remark} multiline minRows={2} value={remark} disabled={unavailable} slotProps={{htmlInput:{maxLength:500}}} onChange={e=>setRemark(e.target.value)}/>
 </Box></Paper></Box>
 {itemDialog&&<MaterialItemDialog orgId={orgId} context="INVENTORY" baseId={selectedItem?.baseId} startNew={itemDialog.startNew} languageCode={languageCode} canRegister={canRegister} onClose={()=>setItemDialog(null)} onSelect={row=>{setSelectedItem(row);setItems(current=>current.some(item=>item.id===row.id)?current:[...current,row]);setItemDialog(null);}}/>}
 <Dialog open={approvalOpen} fullWidth maxWidth="md" onClose={()=>{if(!unavailable)setApprovalOpen(false);}}><ApprovalDialogTitle languageCode={languageCode} onOpenSource={()=>setApprovalOpen(false)} disabled={unavailable}>{a.title} / {a.CREATE}</ApprovalDialogTitle><DialogContent><Stack spacing={2}>
  <Typography variant="body2">{[date,user?.name,direction==='IN'?receipt:issue,master&&materialItemName(master,languageCode),variant&&variantName(entryAttributes,languageCode),quantity,master&&materialUnitLabel(master.data.unit,entryAttributes,languageCode)].filter(Boolean).join(' · ')}</Typography>
  {!approval&&!error&&<LinearProgress/>}
  {!approvalOnly&&needsApprovalReason(approval)&&<ApprovalReasonField languageCode={languageCode} value={requestReason} onChange={setRequestReason} disabled={unavailable}/>}
  {approval&&<ApprovalStageFlow automatic={approval.automatic===true} drafter={approval.drafter} stages={approval.stages.map(stage=>({...stage,candidates:stage.candidates||[{id:stage.employeeId,name:stage.name}]}))} languageCode={languageCode} value={approvalSelection} onChange={(key,id)=>setApprovalSelection(current=>({...current,[key+'EmployeeId']:id}))} disabled={unavailable}/>}
  {error&&<AppNotice severity="error" action={<Button disabled={busy} onClick={()=>pending.current?save():setReload(n=>n+1)}>{t.retry}</Button>}>{error}</AppNotice>}
 </Stack></DialogContent><DialogActions><Button variant="outlined" disabled={unavailable} onClick={()=>setApprovalOpen(false)}>{a.cancel}</Button><SaveButton loading={busy} disabled={!approvalOnly&&needsApprovalReason(approval)&&!requestReason.trim()||!approval||!!error&&!pending.current||approval.stages.some(stage=>!stage.employeeId)} onClick={()=>approvalOnly?setApprovalOpen(false):save()}>{pending.current&&error?t.retry:approvalOnly?t.save:a.submit}</SaveButton></DialogActions></Dialog></PageContentStack></AppPageContainer>;
}

export function InventoryRows({view,keyword='',start='',end=''}){
 const {activeOrgId:orgId}=useAuth(),{languageCode}=useLanguage();
 const t=materialItemText[languageCode]||materialItemText.en;
 const [, ,itemLabel,, , ,qty,dateLabel,remarkLabel]=labels[languageCode]||labels.en;
 const [rows,setRows]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const history=view==='history',location=useLocation(),variantId=new URLSearchParams(location.search).get('variantId')||undefined;
 const a=inventoryApprovalText[languageCode]||inventoryApprovalText.en;
 const [editing,setEditing]=useState(null),[deleting,setDeleting]=useState(null),[classifying,setClassifying]=useState(null);
 useEffect(()=>{setEditing(null);},[orgId]);
 const c=inventoryColorText[languageCode]||inventoryColorText.en,conversionText=materialConversionText[languageCode]||materialConversionText.en;
 useEffect(()=>{
  let active=true;
  (setNoticeErrorCause(null), setError(false));setLoading(true);
  requestJSON('/inventory-entry/'+(history?'history':'stock')+buildQueryString({orgId,...(history&&variantId?{variantId}:{})}),{skipCache:true}).then(data=>{if(active)setRows(data);}).catch((noticeFailure)=>{if(active)(setNoticeErrorCause(noticeFailure), setError(true));}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[orgId,history,reload,variantId]);
 useWorkspaceRefreshOnEvent({orgId,topics:[history?'inventory-movements':'inventory-stock'],isBlocked:Boolean(classifying||editing||deleting),onRefresh:()=>setReload(n=>n+1)});
 const columns=[...(history?[dateLabel,(inventoryEntryText[languageCode]||inventoryEntryText.en).user]:[]),masterLabels[languageCode]||masterLabels.en,itemLabel,qty,t.unit,...(history?[a.purchase,remarkLabel,a.status,a.actions]:[t.color,a.actions])];
 const displayed=rows?.filter(row=>(!history||(!start||row.date>=start)&&(!end||row.date<=end))&&[row.master.baseSnapshot.code,materialItemName(row.master,languageCode),variantName(row.attributes,languageCode),row.remark,row.userSnapshot?.name,row.userSnapshot?.employeeNo,...(row.sources||[]).flatMap(source=>[variantName(source.attributes,languageCode),source.master.unit?.code])].join(' ').toLowerCase().includes(keyword.trim().toLowerCase()));
 return <Stack spacing={2}>{error&&<AppNotice cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>}{history&&<InventoryApprovalPanel onChanged={()=>setReload(n=>n+1)}/>}{!history&&<>{rows?.some(row=>row.conversionUnavailable)&&<AppNotice severity="info">{conversionText.unconverted}</AppNotice>}{rows?.some(row=>row.representativeMissing)&&<AppNotice severity="info">{conversionText.notConfigured}</AppNotice>}{rows?.some(row=>row.colorMissing)&&<AppNotice severity="warning">{c.missing}</AppNotice>}</>}<TableContainer data-result-viewport component={Paper} variant="outlined" aria-busy={loading}><Table data-table-kind="summary" size="small">
  <TableHead><TableRow>{columns.map((column,index)=><TableActionsHeader when={index===columns.length-1} languageCode={languageCode} key={column} align={index===(history?4:2)?'right':undefined} sx={history&&index===columns.length-1?{position:'sticky',right:0,bgcolor:'background.paper'}:undefined}>{column}</TableActionsHeader>)}</TableRow></TableHead>
  <TableBody>{displayed?.map(row=><TableRow key={row.id}>
   {history&&<><TableCell>{row.date}</TableCell><TableCell>{row.userSnapshot?[row.userSnapshot.employeeNo,row.userSnapshot.name].filter(Boolean).join(' / '):'\u2014'}</TableCell></>}<TableCell>{materialItemName(row.master,languageCode)}</TableCell>
   <TableCell>{variantName(row.attributes,languageCode)}</TableCell><TableCell align="right">{quantityText(row.quantity)}{row.attributes?.winding&&<Typography variant="caption" component="div">{windingTotalMeters(row.attributes,row.quantity)} m</Typography>}</TableCell>
   <TableCell>{materialUnitLabel(row.master.unit,row.attributes,languageCode)}</TableCell>{!history&&<><TableCell>{materialItemName(row.attributes.color,languageCode)||row.attributes.color?.code||'\u2014'}</TableCell><TableCell>{(row.sources||[row]).filter(source=>source.colorMissing).map(source=><Button key={source.id} onClick={()=>setClassifying(source)}>{c.classify}{row.sources?.length>1?' ? '+materialUnitLabel(source.master.unit,source.attributes,languageCode):''}</Button>)}</TableCell></>}{history&&<><TableCell>{row.purchaseSnapshot?[row.purchaseSnapshot,...(row.purchaseSnapshot.additional||[])].map(item=>[item.managementNumber||item.requestId,item.line].join(' / ')).join(', '):'\u2014'}</TableCell><TableCell>{row.remark}</TableCell><TableCell>{row.updatePending?a.UPDATE+' \u00b7 '+a.PENDING:row.deletePending?a.DELETE+' \u00b7 '+a.PENDING:a[row.status]}</TableCell><TableActionsCell showOpen={false} sx={{position:'sticky',right:0,bgcolor:'background.paper'}}><Button disabled={row.status!=='APPROVED'||row.deletePending||row.updatePending} onClick={()=>setEditing(row)}>{a.edit}</Button><Button disabled={!!deleting||!!editing||row.deletePending||row.updatePending} onClick={()=>setDeleting(row)}>{a.delete}</Button></TableActionsCell></>}
  </TableRow>)}{(loading||error||!displayed?.length)&&<TableStatusRow errorCause={noticeErrorCause} colSpan={columns.length} languageCode={languageCode} loading={loading} error={error} onRetry={()=>setReload(n=>n+1)}/>}</TableBody>
 </Table></TableContainer>{classifying&&<StockColorDialog row={classifying} orgId={orgId} languageCode={languageCode} onClose={()=>setClassifying(null)} onSaved={()=>{setClassifying(null);setReload(n=>n+1);}}/>}{editing&&<InventoryUpdateDialog key={orgId+':'+editing.id} row={editing} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);setReload(n=>n+1);}}/>}{deleting&&<InventoryDeleteDialog key={orgId+':'+deleting.id} row={deleting} onClose={()=>setDeleting(null)} onSaved={()=>{setDeleting(null);setReload(n=>n+1);}}/>}</Stack>;
}
