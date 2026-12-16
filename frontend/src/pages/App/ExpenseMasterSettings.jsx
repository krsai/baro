import {noEvidenceText} from '../../utils/ledgerNoEvidence.mjs';
import {explainUserNotice} from '../../utils/userNotice';
import {TableActionsCell,TableActionsHeader} from '../../components/TableActions';
import {getRowActionsLabel} from '../../constants/rowActions';
import Dialog from '../../components/AppDialog';
import TableStatusRow from '../../components/TableStatusRow';
import {getUiMessage} from '../../constants/uiMessages';
import InformationButton from '../../components/InformationButton';
import {partnerHandledCodesInformation,industryMaterialsInformation} from '../../constants/informationContent';
import {dialogTitle} from '../../constants/dialogTitles';
import useChangeDrivenEffect from '../../hooks/useChangeDrivenEffect';
import {partnerHandledItemsText} from '../../constants/partnerHandledItems';
import {materialIndustryText} from '../../constants/materialIndustry';
import {usageCountLabel} from '../../constants/accountingCodeUsage';
import useReferenceSettingsRefresh from '../../hooks/useReferenceSettingsRefresh';
import {partnerIndustryLabel} from '../../utils/partnerIndustry.mjs';
import {PARTNER_CLASSIFICATION_TEXT} from '../../utils/partnerClassification.mjs';
import SettingDeleteButton from '../../components/SettingDeleteButton';
import LocalizedNameFields from '../../components/LocalizedNameFields';
import { hasLocalizedName } from '../../utils/localizedName.mjs';
import React, { useCallback,useEffect,useRef,useState } from 'react';
import {Button,CircularProgress,Typography,TableContainer,MenuItem,Checkbox,DialogActions,DialogContent,DialogTitle,FormControlLabel,IconButton,Paper,Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Switch} from '@mui/material';
import Alert from "../../components/AppNotice";
import ChevronRight from '@mui/icons-material/ChevronRight';
import StatusLabel from '../../components/StatusLabel';
import HierarchyPanel from '../../components/HierarchyPanel';
import { INDUSTRY_TREE_TEXT } from '../../constants/industryHierarchy';
import EditIcon from '@mui/icons-material/VisibilityOutlined';
import AppPageContainer from '../../components/AppPageContainer';
import SaveButton from '../../components/SaveButton';
import { EXPENSE_TEXT } from '../../constants/expenseTypes';
import OutsourcingServiceDialog, { serviceName, TRANSACTION_TEXT } from '../../components/OutsourcingServiceDialog';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { requestJSON } from '../../utils/apiClient';
import {useRequestScopeContext} from '../../context/RequestScopeContext';

import {systemIndustryUsageReason} from '../../utils/systemIndustryUsage.mjs';

const unitErrors={
  ko:{save:'단위를 저장하지 못했습니다. 입력 내용은 유지됩니다.',duplicate:'이미 등록된 단위 코드입니다.'},
  en:{save:'Could not save the unit. Your input has been retained.',duplicate:'This unit code is already registered.'},
  vi:{save:'Không thể lưu đơn vị. Nội dung đã nhập được giữ lại.',duplicate:'Mã đơn vị này đã được đăng ký.'},
};

const UNIT_CATEGORY_LABELS={PACKAGING:['포장','Packaging','Đóng gói'],LENGTH:['길이','Length','Chiều dài'],AREA:['면적','Area','Diện tích'],WEIGHT:['중량','Weight','Khối lượng'],VOLUME:['부피','Volume','Thể tích'],COUNT:['수량','Count','Số lượng'],TIME:['시간','Time','Thời gian'],SERVICE:['서비스','Service','Dịch vụ']};
const unitCategoryLabel=(key,language)=>UNIT_CATEGORY_LABELS[key]?.[language==='ko'?0:language==='vi'?2:1]||key;

export default function ExpenseMasterSettings({ units = false }) {
  const industries=!units;
  const { languageCode } = useLanguage(), { activeOrgId } = useAuth();
  const {active}=useRequestScopeContext();
  const loadSequence=useRef(0);
  const original = EXPENSE_TEXT[languageCode] || EXPENSE_TEXT.ko, common = TRANSACTION_TEXT[languageCode] || TRANSACTION_TEXT.ko;
  const unitLabels={ko:{types:'단위 관리',type:'단위',add:'단위 등록'},en:{types:'Units',type:'Unit',add:'Add unit'},vi:{types:'Quản lý đơn vị',type:'Đơn vị',add:'Thêm đơn vị'}}[languageCode]||{types:'Units',type:'Unit',add:'Add unit'};
  const text=units?{...original,...unitLabels}:original;
  const path = units ? '/system-setting-defaults/expense-units' : '/system-setting-defaults/services';
  const tree = INDUSTRY_TREE_TEXT[languageCode] || INDUSTRY_TREE_TEXT.en;
  const rolePath='/system-setting-defaults/partner-roles';
  const roleText=({ko:{add:'구분 등록',edit:'구분 상세'},en:{add:'Add category',edit:'category Details'},vi:{add:'Thêm nhóm',edit:'Chi tiết nhóm'}})[languageCode]||{add:'Add category',edit:'category Details'};
  const [roleForm,setRoleForm]=useState(null),[roleError,setRoleError]=useState('');
  const saveRole=async()=>{
    setSaving(true);setRoleError('');
    try{const {nameEn,nameKo,nameVi}=roleForm;await requestJSON(rolePath+(roleForm.id?'/'+roleForm.id:''),{method:roleForm.id?'PUT':'POST',body:JSON.stringify({nameEn,nameKo,nameVi})});setRoleForm(null);await load();}
    catch (noticeFailure){setRoleError(explainUserNotice(noticeFailure, common.error, languageCode));}finally{setSaving(false);}
  };
  const [types,setTypes] = useState([]), [category,setCategory] = useState(null), [loading,setLoading] = useState(true);
  const [rows,setRows] = useState([]), [form,setForm] = useState(null), [industryId,setIndustryId] = useState(null), [open,setOpen] = useState(false), [error,setError] = useState(''), [saving,setSaving] = useState(false);
  const load = useCallback(async () => {
    const sequence=++loadSequence.current;
    setLoading(true);setError('');
    try {
      const [items,parents]=await Promise.all([requestJSON(path,{skipCache:true}),industries?requestJSON('/system-setting-defaults/partner-roles',{skipCache:true}):Promise.resolve([])]);
      if(sequence!==loadSequence.current)return;
      setRows(items);setTypes(parents);
      if(industries)setCategory(current=>parents.some(row=>row.id===current)?current:parents[0]?.id??null);
    }catch (noticeFailure){if(sequence===loadSequence.current)setError(explainUserNotice(noticeFailure, common.loadError, languageCode));}finally{if(sequence===loadSequence.current)setLoading(false);}
  },[path,industries,common.loadError]);
  useChangeDrivenEffect(() => {if(active)load();return()=>{loadSequence.current++;};}, [load],{active:active});
  useReferenceSettingsRefresh({onRefresh:load,blocked:!!form||!!roleForm||open||saving,enabled:industries});
  const save = async () => {
    setSaving(true); setError('');
    try { const saved=await requestJSON(`${path}${form.id?'/'+form.id:''}`, { method: form.id?'PUT':'POST',headers:{'Content-Type':'application/json'}, body: JSON.stringify(form) }); if(units&&JSON.stringify([...(saved.categories||[])].sort())!==JSON.stringify([...(form.categories||[])].sort()))throw new Error("UNIT_CATEGORIES_NOT_SAVED"); setForm(null); await load(); }
    catch (failure) { setError(explainUserNotice(failure, units?(unitErrors[languageCode]||unitErrors.en)[failure.message==='EXPENSE_UNIT_DUPLICATE'?'duplicate':'save']:common.error, languageCode)); } finally { setSaving(false); }
  };
  const reorder=async(from,to)=>{
    const next=[...types];next.splice(to,0,next.splice(from,1)[0]);setSaving(true);setError('');
    try{await requestJSON('/system-setting-defaults/partner-roles/order',{method:'PUT',body:JSON.stringify({previousIds:types.map(row=>row.id),ids:next.map(row=>row.id)})});setTypes(next);}
    catch (noticeFailure){await load();setError(explainUserNotice(noticeFailure, common.error, languageCode));}finally{setSaving(false);}
  };
  const parents=types;
  const selected=parents.find(row=>row.id===category);
  const visible=industries?rows.filter(row=>(row.partnerRoleId||0)===category&&row.code!=='GENERAL'):rows;
  const handledText=partnerHandledItemsText[languageCode]||partnerHandledItemsText.en;
  const materialText=materialIndustryText[languageCode]||materialIndustryText.en;
  const noEvidenceLabels=noEvidenceText[languageCode]||noEvidenceText.en;
  const toggleNoEvidence=async(row,enabled)=>{setSaving(true);setError('');try{await requestJSON(path+'/'+row.id+'/no-evidence',{method:'PUT',body:JSON.stringify({enabled,revision:row.noEvidenceRevision??0})});await load();}catch(failure){setError(explainUserNotice(failure,common.error,languageCode));}finally{setSaving(false);}};
  const toggleMaterial=async(row,enabled)=>{setSaving(true);setError('');try{await requestJSON(path+'/'+row.id+'/material-management',{method:'PUT',body:JSON.stringify({enabled,revision:row.materialManagementRevision??0})});await load();}catch(failure){setError(explainUserNotice(failure, failure.message==='MATERIAL_ITEMS_IN_USE'?materialText.inUse:failure.message==='ACCOUNTING_INDUSTRY_CHANGED'?materialText.stale:materialText.failed, languageCode));}finally{setSaving(false);}};
  const toggleHandled=async(row,enabled)=>{setSaving(true);setError('');try{await requestJSON(path+'/'+row.id+'/handled-items',{method:'PUT',body:JSON.stringify({enabled,revision:row.handledItemRevision??0})});await load();}catch(failure){setError(explainUserNotice(failure, failure.message==='PARTNER_HANDLED_ITEMS_CHANGED'?handledText.stale:handledText.saveFailed, languageCode));}finally{setSaving(false);}};
  const table=<TableContainer><Table data-table-kind="entry" size="small"><TableHead><TableRow>{units&&<TableCell>{common.code}</TableCell>}<TableCell>{industries ? tree.industry : text.type}</TableCell>{units&&<TableCell>{{ko:"속성",en:"Categories",vi:"Thuộc tính"}[languageCode]||"Categories"}</TableCell>}{industries&&<TableCell><Stack direction="row" alignItems="center" spacing={.5}><span>{handledText.toggle}</span><InformationButton content={partnerHandledCodesInformation} languageCode={languageCode}/></Stack></TableCell>}{industries&&<TableCell><Stack direction="row" alignItems="center" spacing={.5}><span>{materialText.toggle}</span><InformationButton content={industryMaterialsInformation} languageCode={languageCode}/></Stack></TableCell>}{industries&&<TableCell>{noEvidenceLabels.allowed}</TableCell>}<TableCell>{industries?({ko:'사용 업체',en:'Companies using',vi:'Doanh nghiệp sử dụng'}[languageCode]||'Companies using'):tree.active}</TableCell>{units&&<TableCell>{{ko:"사용 이력",en:"Usage history",vi:"Lịch sử sử dụng"}[languageCode]||"Usage history"}</TableCell>}<TableActionsHeader languageCode={languageCode}>{getRowActionsLabel(languageCode)}</TableActionsHeader></TableRow></TableHead><TableBody>
    {visible.map((row,index)=><TableRow key={row.id}>{units&&<TableCell>{row.code}</TableCell>}<TableCell>{industries?partnerIndustryLabel(row,languageCode):serviceName(row,languageCode)}</TableCell>{units&&<TableCell>{row.categories?.length?row.categories.map(key=>unitCategoryLabel(key,languageCode)).join(", "):"—"}</TableCell>}{industries&&<TableCell><Switch size="small" checked={row.handledItemSelection===true} disabled={loading||saving} slotProps={{input:{'aria-label':serviceName(row,languageCode)+' / '+handledText.toggle,role:'switch'}}} onChange={event=>toggleHandled(row,event.target.checked)}/></TableCell>}{industries&&<TableCell><Switch size="small" checked={row.materialManagement===true} disabled={loading||saving||!row.isActive} slotProps={{input:{'aria-label':serviceName(row,languageCode)+' / '+materialText.toggle,role:'switch'}}} onChange={event=>toggleMaterial(row,event.target.checked)}/></TableCell>}{industries&&<TableCell><Switch size="small" checked={row.noEvidenceAllowed===true} disabled={loading||saving||!row.isActive} slotProps={{input:{'aria-label':serviceName(row,languageCode)+' / '+noEvidenceLabels.allowed,role:'switch'}}} onChange={event=>toggleNoEvidence(row,event.target.checked)}/></TableCell>}<TableCell><StatusLabel tone={industries?((row.activeCompanyCount??null)>0?'blue':'gray'):row.isActive?'blue':'gray'} label={industries?usageCountLabel((row.activeCompanyCount??null),languageCode):row.isActive?tree.active:tree.inactive}/></TableCell>{units&&<TableCell>{row.hasUsageHistory===true?({ko:'사용됨',en:'Used',vi:'Đã sử dụng'}[languageCode]||'Used'):row.hasUsageHistory===false?({ko:'미사용',en:'Unused',vi:'Chưa sử dụng'}[languageCode]||'Unused'):'—'}</TableCell>}<TableActionsCell showOpen={false} align="right"><Stack direction="row" justifyContent="flex-end"><IconButton disabled={saving} color="primary" aria-label={tree.edit} onClick={()=>{if(industries){setIndustryId(row.id);setOpen(true);}else {setError('');setForm(row);}}}><EditIcon fontSize="small"/></IconButton>{(industries||units)&&<SettingDeleteButton path={path} id={row.id} name={serviceName(row,languageCode)} used={row.hasUsageHistory!==false} usedReason={industries?systemIndustryUsageReason(row,languageCode):undefined} disabled={loading||Boolean(error)} languageCode={languageCode} onDeleted={load} onError={async message=>{await load();setError(message);}}/>}</Stack></TableActionsCell></TableRow>)}
    {!visible.length&&<TableStatusRow colSpan={units?6:6} languageCode={languageCode} state="empty"/>}
  </TableBody></Table></TableContainer>;
  return <AppPageContainer title={industries ? text.industries : text.types} titleActions={units?<Button variant="contained" disabled={loading} onClick={()=>{setError('');setForm({code:'',nameEn:'',nameKo:'',nameVi:'',isActive:true,sortOrder:0});}}>{unitLabels.add}</Button>:industries && <Stack direction="row" spacing={1}><Button variant="outlined" disabled={loading||saving} onClick={()=>{setRoleError('');setRoleForm({nameEn:'',nameKo:'',nameVi:''});}}>{roleText.add}</Button><Button variant="contained" disabled={loading||Boolean(error)} onClick={() => { setIndustryId(null); setOpen(true); }}>{common.addIndustry}</Button></Stack>}>

    {error&&!form&&<Alert severity="error" action={<Button onClick={load}>{common.loadError}</Button>}>{error}</Alert>}
    {loading?<CircularProgress size={24}/>:industries?<HierarchyPanel label={tree.category} items={parents.map(parent=>({id:parent.id,label:serviceName(parent,languageCode),count:rows.filter(row=>(row.partnerRoleId||0)===parent.id&&row.code!=='GENERAL').length}))} selectedId={category} onSelect={setCategory} onReorder={reorder} reorderDisabled={saving||loading}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{mb:2}}><Typography variant="subtitle2">{serviceName(selected,languageCode)}</Typography><ChevronRight fontSize="small" color="disabled"/><Typography variant="subtitle2">{tree.industry}</Typography></Stack>
      {selected&&<Stack direction="row" spacing={1} justifyContent="flex-end" sx={{mb:1}}><Button disabled={saving} onClick={()=>{setRoleError('');setRoleForm({...selected});}}>{roleText.edit}</Button><SettingDeleteButton path={rolePath} id={selected.id} name={serviceName(selected,languageCode)} used={rows.some(row=>row.partnerRoleId===selected.id)} disabled={saving||loading} languageCode={languageCode} onDeleted={load} onError={setError}/></Stack>}
      {table}
      {rows.some(row=>row.code==='GENERAL'&&row.partnerRoleId===category)&&<Typography variant="caption" color="text.secondary" sx={{display:'block',mt:2}}>{(PARTNER_CLASSIFICATION_TEXT[languageCode]||PARTNER_CLASSIFICATION_TEXT.en).legacy}: GENERAL</Typography>}
    </HierarchyPanel>:<Paper variant="outlined">{table}</Paper>}
    <OutsourcingServiceDialog systemDefaults partnerIndustryOnly initialServiceId={industryId} initialPartnerRoleId={category||null} open={open} onClose={() => setOpen(false)} onSaved={load} orgId={activeOrgId} languageCode={languageCode} />
    <Dialog open={Boolean(roleForm)} onClose={()=>!saving&&setRoleForm(null)} fullWidth maxWidth="sm"><DialogTitle>{dialogTitle(roleForm?.id?'categoryEdit':'categoryCreate',languageCode)}</DialogTitle><DialogContent>{roleForm&&<Stack spacing={2} sx={{pt:1}}>{roleError&&<Alert severity="error">{roleError}</Alert>}<LocalizedNameFields value={roleForm} languageCode={languageCode} disabled={saving} onChange={(key,value)=>setRoleForm(prev=>({...prev,[key]:value}))}/></Stack>}</DialogContent><DialogActions><SaveButton loading={saving} disabled={!roleForm||!hasLocalizedName(roleForm)} onClick={saveRole}>{common.save}</SaveButton></DialogActions></Dialog>
    <Dialog open={Boolean(form)} onClose={() => !saving && setForm(null)} fullWidth maxWidth="sm"><DialogTitle>{dialogTitle(form?.id?'unitEdit':'unitCreate',languageCode)}</DialogTitle><DialogContent>{form && <Stack spacing={2} sx={{ pt: 1 }}>{error&&<Alert severity="error">{error}</Alert>}{<TextField label={common.code} inputProps={{'data-text-case':'preserve'}} required value={form.code} disabled={saving} onChange={event=>setForm({...form,code:event.target.value})}/>}<TextField select label={({ko:'속성 (선택)',en:'Categories (optional)',vi:'Thuộc tính (tùy chọn)'})[languageCode]||'Categories'} value={form.categories||[]} SelectProps={{multiple:true}} onChange={event=>setForm({...form,categories:event.target.value})} disabled={saving}>{Object.entries(UNIT_CATEGORY_LABELS).map(([key,labels])=><MenuItem key={key} value={key}>{labels[languageCode==='ko'?0:languageCode==='vi'?2:1]}</MenuItem>)}</TextField><LocalizedNameFields value={form} languageCode={languageCode} disabled={saving} onChange={(key, value) => setForm(prev => ({ ...prev, [key]: value }))} /><FormControlLabel label={languageCode === 'ko' ? '사용 중' : 'Active'} control={<Checkbox checked={form.isActive} disabled={saving} onChange={event => setForm({ ...form, isActive: event.target.checked })} />} /></Stack>}</DialogContent><DialogActions><SaveButton loading={saving} disabled={saving || !form || (!hasLocalizedName(form)||units&&!/^[A-Za-z][A-Za-z0-9_./]{0,29}$/.test(form.code))} onClick={save}>{form?.id?getUiMessage('common.save','Save',languageCode):common.save}</SaveButton></DialogActions></Dialog>
  </AppPageContainer>;
}
