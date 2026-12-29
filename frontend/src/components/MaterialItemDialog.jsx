import useSourceLoader from '../hooks/useSourceLoader';
import {validWinding} from '../constants/materialConversion';
import {explainUserNotice} from '../utils/userNotice';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Box,Button,Stack} from '@mui/material';
import InformationButton from './InformationButton';
import {materialItemInformation} from '../constants/materialItemInformation';
import AddIcon from '@mui/icons-material/Add';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import MaterialVariantRows,{materialVariantSearch} from './MaterialVariantRows';
import MaterialVariantForm from './MaterialVariantForm';
import SearchInput from './SearchInput';
import AppNotice from './AppNotice';
import {usePageDialogs} from './PageDialogProvider';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {initialChoice} from '../utils/initialChoice.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {rankMaterialCandidates} from '../utils/materialSimilarity.mjs';
import {materialRegistrationText} from '../constants/materialRegistration';
import useMaterialRegistrationAccess from '../hooks/useMaterialRegistrationAccess';
import {materialItemName,materialItemText} from '../constants/materialItems';
import {materialVariantManagementText,variantManagementError} from '../constants/materialVariantManagement';
import {isWindingUnit} from '../utils/materialWinding.mjs';
import {materialWindingText} from '../constants/materialWinding';

export default function MaterialItemDialog(props){return <ItemDialog key={props.orgId+':'+props.context+':'+(props.baseId||'all')} {...props}/>;}
function ItemDialog({orgId,baseId,codes,units,context='MATERIAL',languageCode,onClose,onSelect,onRegistered,canRegister=true,startNew=false}){
 const t=materialItemText[languageCode]||materialItemText.en,m=materialVariantManagementText[languageCode]||materialVariantManagementText.en,dialogs=usePageDialogs();
 const [registrationNotice,setRegistrationNotice]=useState('');
 const [reportingUnits,setReportingUnits]=useState(units||[]);
 const registrationAllowed=useMaterialRegistrationAccess(orgId,canRegister);
 const [catalogue,setCatalogue]=useState(codes||null),[items,setItems]=useState([]),[selectedBaseId,setSelectedBaseId]=useState(baseId||null),[query,setQuery]=useState('');
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[form,setForm]=useState(null),[guardState,setGuardState]=useState({dirty:false,locked:false}),[deleting,setDeleting]=useState(false);
 const [values,setValues]=useState({typeText:'',ownerId:null}),updateValues=useCallback(value=>setValues(value),[]);
 const guard=useRef({dirty:false,locked:false}),deletion=useRef(null),sequence=useRef(0),live=useRef(true),initialForm=useRef(startNew);
 const updateGuard=useCallback(value=>setGuardState(value),[]),financial=!['MATERIAL','INVENTORY'].includes(context);
 const load=useSourceLoader(async()=>{
  const token=++sequence.current;setLoading(true);setError('');
  try{
   const catalogueRequest=codes?Promise.resolve({codes,units:units||[]}):requestJSON('/material-items/catalogue'+buildQueryString({orgId,context,baseId:financial?baseId:undefined}),{skipCache:true});
   const path=financial?'/material-items/options'+buildQueryString({orgId,baseId,context,variants:'1'}):context==='INVENTORY'?'/inventory-entry/items'+buildQueryString({orgId}):'/material-items/variants'+buildQueryString({orgId,stock:context==='MATERIAL'?'1':undefined});
   const [masters,rows]=await Promise.all([catalogueRequest,requestJSON(path,{skipCache:true})]);
   if(token!==sequence.current||!live.current)return;
   const available=financial?masters.codes.filter(code=>code.baseId===baseId):masters.codes;
   setCatalogue(available);setReportingUnits(masters.units||[]);setItems(rows);setSelectedBaseId(current=>initialChoice(available,{requested:current||baseId,getValue:code=>code.baseId}));
  }catch (noticeFailure){if(token===sequence.current&&live.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}finally{if(token===sequence.current&&live.current)setLoading(false);}
 },[orgId,baseId,codes,units,context,financial]);
 useEffect(()=>{live.current=true;load();return()=>{live.current=false;sequence.current++;};},[load]);
 useEffect(()=>{if(initialForm.current&&registrationAllowed&&catalogue?.length){initialForm.current=false;setForm({key:crypto.randomUUID(),row:null});}},[registrationAllowed,catalogue]);
 const discard=async()=>{if(guard.current.locked||deleting||deletion.current)return false;return !guard.current.dirty||await dialogs.confirm('',{purpose:'discard'});};
 const close=async()=>{if(await discard())onClose();};
 const changeBase=async code=>{if(code.baseId===selectedBaseId)return;if(!await discard())return;setForm(null);setGuardState({dirty:false,locked:false});setSelectedBaseId(code.baseId);};
 const newItem=async()=>{if(await discard())setForm({key:crypto.randomUUID(),row:null});};
 const cancelForm=async()=>{if(await discard()){setForm(null);setGuardState({dirty:false,locked:false});}};
 const edit=async row=>{if(await discard())setForm({key:crypto.randomUUID(),row});};
 const pick=async row=>{if(!await discard())return;if(isWindingUnit(row.unit)&&!row.attributes?.bundle&&!validWinding(row.attributes?.winding)){setError((materialWindingText[languageCode]||materialWindingText.en).legacy);return;}onSelect(row.source||row);};
 const saved=async result=>{setRegistrationNotice(result.pending?(materialRegistrationText[languageCode]||materialRegistrationText.en).submitted:'');setForm(null);setGuardState({dirty:false,locked:false});emitWorkspaceDataChanged({orgId,topics:['inventory-stock','inventory-movements']});onRegistered?.(result);await load();};
 const remove=async row=>{
  if(deleting||!deletion.current&&!await discard())return;
  if(!deletion.current&&!await dialogs.confirm(m.confirm,{title:m.remove}))return;
  deletion.current??=row;setForm(null);setGuardState({dirty:false,locked:false});setDeleting(true);setError('');
  try{await requestJSON('/material-items/variants/'+deletion.current.id+buildQueryString({orgId}),{method:'DELETE',body:JSON.stringify({revision:deletion.current.revision})});if(!live.current)return;deletion.current=null;setForm(null);await saved({deleted:true});}
  catch(e){if(live.current){if(isDefinitiveRequestError(e))deletion.current=null;setError(explainUserNotice(e, variantManagementError(e,m), languageCode));}}finally{if(live.current)setDeleting(false);}
 };
 const selected=catalogue?.find(code=>code.baseId===selectedBaseId),term=query.trim().toLocaleLowerCase();
 const rows=items.map(source=>{
  const data=source.data||source.master||{},id=source.variantId||source.id,base=catalogue?.find(code=>code.baseId===source.baseId)?.base||source.baseSnapshot||data.baseSnapshot||{};
  const reportingId=base.materialSettings?.representativeUnitId||source.materialSettings?.representativeUnitId;
  const reportingUnit=reportingUnits.find(unit=>unit.id===reportingId)||(source.unit?.id===reportingId?source.unit:data.unit?.id===reportingId?data.unit:null);
  return {...source,id,source,base,reportingUnit,masterId:source.masterId||source.id,unit:source.unit||data.unit,attributes:source.attributes||{owner:data.itemOwnerSnapshot,type:data.itemAttributeSnapshot?.type,color:data.color,dimensions:data.details,...(data.winding?{winding:data.winding}:{}),...(data.bundle?{bundle:data.bundle}:{})}};
 });
 const nameMatches=base=>[base?.code,materialItemName(base,languageCode)].join(' ').toLocaleLowerCase().includes(term);
 const masters=(catalogue||[]).filter(code=>!term||nameMatches(code.base)||rows.some(row=>row.baseId===code.baseId&&materialVariantSearch(row).includes(term)));
 const filtered=rows.filter(row=>row.baseId===selectedBaseId&&(row.id===form?.row?.id||!term||nameMatches(selected?.base)||materialVariantSearch(row).includes(term)));
 const locked=guardState.locked||deleting||Boolean(deletion.current);
 const editor=form&&selected&&<MaterialVariantForm key={form.key} orgId={orgId} baseId={selectedBaseId} row={form.row} defaultOwnerId={context==='EXPENSE'?orgId:undefined} languageCode={languageCode} guard={guard} onGuardChange={updateGuard} onValuesChange={updateValues} onCancel={cancelForm} onSaved={saved}/>;
 return <ListDetailDialog open languageCode={languageCode} closeDisabled={locked} title={<Box component="span" sx={{display:'inline-flex',alignItems:'center',gap:.5,minWidth:0,maxWidth:'100%','& > .MuiIconButton-root':{flexShrink:0}}}><Box component="span" title={selected?`${materialItemName(selected.base,languageCode)} · ${t.items}`:t.items} sx={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{selected?`${materialItemName(selected.base,languageCode)} · ${t.items}`:t.items}</Box><InformationButton content={materialItemInformation} languageCode={languageCode}/></Box>} onClose={close} slotProps={{paper:{'aria-label':t.items,'aria-labelledby':undefined}}}
  layoutProps={{listWidth:'minmax(160px,220px)',detailWidth:'minmax(0,1fr)'}}
  titleActions={canRegister&&registrationAllowed&&<Button variant="contained" startIcon={<AddIcon/>} disabled={loading||!selected||locked} onClick={newItem}>{t.add}</Button>}
  search={<SearchInput value={query} onChange={event=>setQuery(event.target.value)} disabled={locked}/>}
  list={<DialogRecordList rows={masters} getKey={code=>code.baseId} columns={[{key:'name',label:t.name,value:code=>materialItemName(code.base,languageCode)}]} selectedKey={selectedBaseId} onSelect={changeBase} onPreview={changeBase} previewDisabled={guardState.dirty} disabled={locked} loading={loading&&!catalogue} error={Boolean(error)&&!catalogue} onRetry={load} languageCode={languageCode} sx={{maxHeight:{xs:170,md:'none'}}}/>}
  detail={<Stack spacing={2} sx={{minHeight:0,height:{md:'100%'}}}>
   {registrationNotice&&<AppNotice severity="success">{registrationNotice}</AppNotice>}
   {error&&<AppNotice severity="error" action={<Button disabled={deleting||guardState.locked} onClick={()=>deletion.current?remove(deletion.current):load()}>{t.retry}</Button>}>{error}</AppNotice>}
   {form&&!form.row&&editor}
   <MaterialVariantRows showPurchasePrices={context==='MATERIAL'} showRepresentativeUnit showUnitCategories={!financial} editingId={form?.row?.id} renderEditor={()=>editor} rows={form&&!form.row?rankMaterialCandidates(filtered,values.typeText,values.ownerId):filtered} showName languageCode={languageCode} onPick={onSelect?pick:undefined} onEdit={!onSelect&&canRegister?edit:undefined} onDelete={!onSelect&&canRegister?remove:undefined} disabled={locked} loading={loading} error={Boolean(error)&&!items.length} onRetry={load}/>
  </Stack>}
  actions={<Button disabled={locked} onClick={close}>{t.close}</Button>}/>;
}
