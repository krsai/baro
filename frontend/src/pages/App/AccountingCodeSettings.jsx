import useSourceLoader from '../../hooks/useSourceLoader';
import {materialConversionText,materialUnitDimension} from '../../constants/materialConversion';
import ExpenseLookupField from '../../components/ExpenseLookupField';
import {explainUserNotice} from '../../utils/userNotice';
import {TableActionsCell} from '../../components/TableActions';
import {getRowActionsLabel} from '../../constants/rowActions';
import Dialog from '../../components/AppDialog';
import TableStatusRow from '../../components/TableStatusRow';
import SearchInput from '../../components/SearchInput';
import {materialIndustryText} from '../../constants/materialIndustry';
import {dialogTitle} from '../../constants/dialogTitles';
import {accountingCompactText} from '../../constants/accountingCompact';
import useChangeDrivenEffect from '../../hooks/useChangeDrivenEffect';
import {ITEM_ATTRIBUTE_TEXT} from '../../constants/itemAttributes';
import {masterInputModes,MATERIAL_SETTINGS_TEXT} from '../../components/MaterialCodeSettings';
import useReferenceSettingsRefresh from '../../hooks/useReferenceSettingsRefresh';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import {accountingCodeUsageText,usageCountLabel} from '../../constants/accountingCodeUsage';
import SelectionSummaryRow from '../../components/SelectionSummaryRow';
import {accountingDirectionText} from '../../constants/accountingDirection';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,Chip,DialogActions,DialogContent,DialogTitle,IconButton,MenuItem,Slide,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Tooltip,Typography,useMediaQuery} from '@mui/material';
import Alert from "../../components/AppNotice";
import EditIcon from '@mui/icons-material/VisibilityOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ViewSidebarOutlinedIcon from '@mui/icons-material/ViewSidebarOutlined';
import AccountingSubtypePanel,{SUBTYPE_PICKER_TEXT} from '../../components/AccountingSubtypePanel';
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import HierarchyPanel from '../../components/HierarchyPanel';
import AccountingInputPanel from '../../components/AccountingInputPanel';
import {EXPENSE_TEXT} from '../../constants/expenseTypes';
import LocalizedNameFields from '../../components/LocalizedNameFields';
import SettingDeleteButton from '../../components/SettingDeleteButton';
import SaveButton from '../../components/SaveButton';
import {hasLocalizedName} from '../../utils/localizedName.mjs';
import {classificationName} from '../../utils/partnerClassification.mjs';
import {useLanguage} from '../../context/LanguageContext';
import {requestJSON} from '../../utils/apiClient';

const TEXT={
 ko:{title:'취급 코드 관리',all:'전체 코드',category:'구분 · 세부 업종',industry:'세부 업종',add:'기본 코드 등록',code:'기본 코드',name:'거래 내용',edit:'상세',save:'저장',cancel:'취소',empty:'등록된 기본 코드가 없습니다.',error:'설정을 불러오거나 저장하지 못했습니다.',conflict:'같은 기본 코드 또는 변경할 회사별 코드가 이미 있습니다. 다른 코드를 입력해 주세요.',stale:'연결 세부 업종이 변경되었습니다. 다시 조회한 후 저장하세요.',mode:'입력 방식',PROCESS:'생산 실적 연결',LOGISTICS:'운송 비용',GENERAL:'일반 비용'},
 en:{title:'Business codes',all:'All codes',category:'Categories > Industries',industry:'Industry',add:'Add base code',code:'Base code',name:'Description',edit:'Details',save:'Save',cancel:'Cancel',empty:'No base codes registered.',error:'Could not load or save settings.',conflict:'The base code or a resulting company code already exists. Enter a different code.',stale:'Linked industries changed. Reload before saving.',mode:'Input method',PROCESS:'Production record',LOGISTICS:'Transport cost',GENERAL:'General cost'},
 vi:{title:'Mã nghiệp vụ',all:'Tất cả mã',category:'Nhóm > ngành nghề',industry:'Ngành nghề',add:'Thêm mã gốc',code:'Mã gốc',name:'Nội dung',edit:'Chi tiết',save:'Lưu',cancel:'Hủy',empty:'Chưa có mã gốc.',error:'Không thể tải hoặc lưu cài đặt.',conflict:'Mã gốc hoặc mã công ty sau khi đổi đã tồn tại. Vui lòng nhập mã khác.',stale:'Ngành nghề liên kết đã thay đổi. Tải lại trước khi lưu.',mode:'Cách nhập',PROCESS:'Sản lượng gia công',LOGISTICS:'Chi phí vận chuyển',GENERAL:'Chi phí chung'},
};
const path='/system-setting-defaults/code-bases';
export default function AccountingCodeSettings(){
 const {active}=useRequestScopeContext();
 const {languageCode}=useLanguage(),text=TEXT[languageCode]||TEXT.en,name=row=>classificationName(row,languageCode);
 const usageText=accountingCodeUsageText[languageCode]||accountingCodeUsageText.en;
 const usageEntries=row=>['expense','ledger','settlement','invoice','history','types','handled','materials'].map(key=>({key,label:usageText[key==='history'?'past':key],count:row.transactionUsage?.[key]||0}));
 const usageTitle=row=>row.transactionUsage?usageEntries(row).filter(item=>item.count).map(item=>item.label+': '+item.count).join(' / '):'';
 const [units,setUnits]=useState(null),[unitError,setUnitError]=useState(false),[unitRetry,setUnitRetry]=useState(0);
 const [noticeUnitErrorCause,setNoticeUnitErrorCause]=useState(null);
 const [usageRow,setUsageRow]=useState(null);
 const directionText=accountingDirectionText[languageCode]||accountingDirectionText.en;
 const inputsText=EXPENSE_TEXT[languageCode]||EXPENSE_TEXT.en;
 const materialText=MATERIAL_SETTINGS_TEXT[languageCode]||MATERIAL_SETTINGS_TEXT.en;
 const [panelKind,setPanelKind]=useState('SUBTYPE');
 const subtypePicker=SUBTYPE_PICKER_TEXT[languageCode]||SUBTYPE_PICKER_TEXT.en;
 const [rows,setRows]=useState([]),[industries,setIndustries]=useState([]),[roles,setRoles]=useState([]),[selected,setSelected]=useState('ALL');
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[form,setForm]=useState(null);
 const [pickerOpen,setPickerOpen]=useState(false),[pickerExiting,setPickerExiting]=useState(false);
 const initialForm=useRef(null),[navigationNotice,setNavigationNotice]=useState('');
 const navigationText=({ko:{previous:'이전 코드',next:'다음 코드',saveFirst:'다른 코드로 이동하기 전에 변경 내용을 저장해 주세요.'},en:{previous:'Previous code',next:'Next code',saveFirst:'Save your changes before moving to another code.'},vi:{previous:'Mã trước',next:'Mã tiếp theo',saveFirst:'Lưu thay đổi trước khi chuyển sang mã khác.'}})[languageCode]||{previous:'Previous code',next:'Next code',saveFirst:'Save your changes before moving to another code.'};
 const showForm=value=>{initialForm.current=JSON.stringify(value);setNavigationNotice('');setError('');setPickerOpen(false);setPickerExiting(false);setForm(value);};
 const openRow=row=>showForm({...row,isActive:row.isAvailable??row.isActive,industryIds:linkedIds(row)});
 useEffect(()=>setNavigationNotice(''),[form]);
 const reducedMotion=useMediaQuery('(prefers-reduced-motion: reduce)'),panelDuration=reducedMotion?0:240,showPicker=pickerOpen||pickerExiting;
 useEffect(()=>{if(!form){setPickerOpen(false);setPickerExiting(false);}},[form]);
 const loadSequence=useRef(0);
 const load=useSourceLoader(async()=>{
  const sequence=++loadSequence.current;
  setLoading(true);setError('');
  try{const [bases,sources,parents]=await Promise.all([requestJSON(path,{skipCache:true}),requestJSON('/system-setting-defaults/services',{skipCache:true}),requestJSON('/system-setting-defaults/partner-roles',{skipCache:true})]);if(sequence!==loadSequence.current)return;setRows(bases);setIndustries(sources);setRoles(parents);}
  catch (noticeFailure){if(sequence===loadSequence.current)setError(explainUserNotice(noticeFailure, text.error, languageCode));}finally{if(sequence===loadSequence.current)setLoading(false);}
 },[]);
 useChangeDrivenEffect(()=>{if(active)load();return()=>{loadSequence.current++;};},[load],{active:active});
 useReferenceSettingsRefresh({onRefresh:load,blocked:!!form||saving});
 const linkedIds=row=>row.industryIds||[];
 const inIndustry=(row,id)=>linkedIds(row).includes(id);
 const inRole=(row,id)=>industries.some(industry=>industry.partnerRoleId===id&&inIndustry(row,industry.id));
 const sourceRows=industries.filter(row=>row.code!=='GENERAL'&&(row.isActive||rows.some(base=>inIndustry(base,row.id))));
 const [search,setSearch]=useState('');
 const query=search.trim().toLowerCase();
 const matches=query?rows.filter(row=>[row.code,name(row),row.nameKo,row.nameEn,row.nameVi]
  .some(value=>value?.toLowerCase().includes(query))):rows;
 const items=[{id:'ALL',label:text.all,count:matches.length},...roles.flatMap(role=>[
  {id:'role:'+role.id,label:name(role),count:matches.filter(row=>inRole(row,role.id)).length},
  ...sourceRows.filter(row=>row.partnerRoleId===role.id).map(industry=>({id:'industry:'+industry.id,label:name(industry),depth:1,count:matches.filter(row=>inIndustry(row,industry.id)).length})),
 ])];
 const [kind,idText]=selected.split(':'),selectedId=Number(idText);
 useEffect(()=>{if(!loading&&!items.some(item=>item.id===selected))setSelected('ALL');},[loading,roles,industries,selected]);
 const visible=selected==='ALL'?matches:matches.filter(row=>kind==='role'?inRole(row,selectedId):inIndustry(row,selectedId));
 const openCreate=()=>{
  const initial=kind==='industry'?sourceRows.find(row=>row.id===selectedId):null;
  showForm({cashDirection:'BOTH',code:'',nameKo:'',nameEn:'',nameVi:'',industryIds:initial?[initial.id]:[],entryMode:'GENERAL',requiredFields:[],orderInput:'HIDDEN',styleInput:'HIDDEN',processInput:'HIDDEN',isActive:true});
 };
 const currentIndex=form?.id?visible.findIndex(row=>row.id===form.id):-1;
 const navigate=offset=>{
  if(saving||loading||showPicker||currentIndex<0||!visible[currentIndex+offset])return;
  if(JSON.stringify(form)!==initialForm.current){setNavigationNotice(navigationText.saveFirst);return;}
  openRow(visible[currentIndex+offset]);
 };
 const navigationKeyDown=event=>{
  if(event.defaultPrevented||event.repeat||event.nativeEvent.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key)||event.target.closest('[data-app-dialog]')!==event.currentTarget||event.target.closest('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="listbox"],[role="menu"],[role="slider"],[role="spinbutton"]'))return;
  if(saving||loading||showPicker||currentIndex<0)return;
  event.preventDefault();event.stopPropagation();navigate(event.key==='ArrowRight'?1:-1);
 };
 const togglePanel=kind=>{if(pickerOpen&&panelKind===kind){closePicker();return;}setPanelKind(kind);setPickerExiting(false);setPickerOpen(true);};
 const activeInputs=form?['customer','order','style','process','transportDate','origin','destination'].filter(key=>['owner','customer','type'].includes(key)?form.attributeInputs?.[key]&&form.attributeInputs[key]!=='HIDDEN':['order','style','process'].includes(key)?form[key+'Input']&&form[key+'Input']!=='HIDDEN':form.requiredFields?.includes(key==='dimensions'?'length':key)):[];
 const materialEnabled=Boolean(form&&sourceRows.some(row=>row.materialManagement&&row.isActive&&form.industryIds.includes(row.id)));
 useEffect(()=>{
  if(!materialEnabled)return;
  let active=true;
  setUnits(null);(setNoticeUnitErrorCause(null), setUnitError(false));
  requestJSON('/system-setting-defaults/expense-units',{skipCache:true})
   .then(rows=>{if(active)setUnits(rows.filter(row=>row.isActive));})
   .catch((noticeFailure)=>{if(active)(setNoticeUnitErrorCause(noticeFailure), setUnitError(true));});
  return()=>{active=false;};
 },[materialEnabled,unitRetry]);
 const representativeText=materialConversionText[languageCode]||materialConversionText.en;
 const representativeOptions=(units||[]).filter(unit=>materialUnitDimension(unit));
 const representative=representativeOptions.find(unit=>unit.id===form?.materialSettings?.representativeUnitId)||null;
 const reportingSettings=settings=>{const {unitIds,unitCategories,...rest}=settings||{};return {enabled:false,stockFields:[],unitInput:'REQUIRED',colorInput:'HIDDEN',...rest};};
 const materialForm=form?{...form,materialSettings:{colorInput:'HIDDEN',unitInput:'REQUIRED',...form.materialSettings,enabled:materialEnabled,stockFields:materialEnabled?[...new Set([...(form.materialSettings?.stockFields||[]),'unit'])]:form.materialSettings?.stockFields||[]}}:null;
 const closePicker=()=>{setPickerExiting(true);setPickerOpen(false);};
 const save=async()=>{
  if(materialEnabled&&!representative){setError(representativeText.representativeRequired);return;}
  setSaving(true);setError('');
  try{
   const {expenseTypeId,expenseType,industryLinks,industries:oldIndustries,variants,isActive,isAvailable,...body}=form;
   await requestJSON(path+(form.id?'/'+form.id:''),{method:form.id?'PUT':'POST',body:JSON.stringify({...body,...(materialEnabled?{materialSettings:reportingSettings(body.materialSettings)}:{}),taxTreatmentIds:[1,2,3]})});setForm(null);await load();
  }catch(failure){setError(explainUserNotice(failure, failure?.message==='MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'?representativeText.representativeRequired:failure?.message==='MATERIAL_CODE_UNIT_REQUIRED'?representativeText.representativeRequired:failure?.message==='MATERIAL_ITEMS_IN_USE'?(materialIndustryText[languageCode]||materialIndustryText.en).inUse:failure?.message==='CODE_RENAME_CONFLICT'?text.conflict:failure?.message==='ACCOUNTING_INDUSTRY_CHANGED'?text.stale:text.error, languageCode));}finally{setSaving(false);}
 };
 const options=sourceRows.filter(row=>row.isActive||form?.industryIds.includes(row.id)).sort((a,b)=>(roles.findIndex(row=>row.id===a.partnerRoleId)-roles.findIndex(row=>row.id===b.partnerRoleId))||a.id-b.id);
 return <AppPageContainer title={text.title} titleActions={<Button variant="contained" disabled={loading||saving} onClick={openCreate}>{text.add}</Button>}>
  <PageContentStack>{error&&<Alert severity="error">{error}</Alert>}
   <HierarchyPanel label={text.category} items={items} selectedId={selected} onSelect={setSelected}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" useFlexGap flexWrap="wrap" gap={1.5} sx={{mb:2}}>
     <Typography variant="subtitle2">{items.find(item=>item.id===selected)?.label||text.all}</Typography>
     <SearchInput id="accounting-code-search" value={search} onChange={event=>setSearch(event.target.value)}
      placeholder={languageCode==='ko'?'기본 코드 또는 거래 내용 검색':languageCode==='vi'?'Tìm mã hoặc nội dung giao dịch':'Search code or description'}/>
    </Stack>
    <TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[text.code,text.name,text.industry,materialText.enabled,directionText.label,usageText.column,getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index}>{label}</TableCell>)}</TableRow></TableHead>
     <TableBody>{visible.map(row=><TableRow key={row.id}>
      <TableCell><Typography fontWeight={700}>{row.code}</Typography></TableCell><TableCell>{name(row)}</TableCell>
      <TableCell>{(row.industries||[]).map(industry=>[name(industry.partnerRole),name(industry)].filter(Boolean).join(' > ')).join(', ')||'—'}</TableCell>
      <TableCell>{row.materialSettings?.enabled?<Chip size="small" color="primary" label={materialText.enabled}/>:'—'}</TableCell><TableCell>{directionText[row.cashDirection||'BOTH']}</TableCell><TableCell>{row.transactionUsage&&<Chip component="button" type="button" onClick={()=>setUsageRow(row)} aria-label={row.code+' · '+usageText.column+' · '+usageCountLabel(row.transactionUsage.current,languageCode)} size="small" variant="outlined" color={row.transactionUsage.current?'primary':'default'} label={usageCountLabel(row.transactionUsage.current,languageCode)}/>} </TableCell><TableActionsCell showOpen={false}><Stack direction="row">
       <IconButton aria-label={text.edit} color="primary" size="small" disabled={loading||saving} onClick={()=>openRow(row)}><EditIcon fontSize="small"/></IconButton>
       <SettingDeleteButton path={path} id={row.id} name={row.code} used={row.hasUsageHistory!==false} usedReason={usageTitle(row)||(!row.transactionUsage?usageText.unavailable:undefined)} disabled={loading||saving} languageCode={languageCode} onDeleted={load} onError={async message=>{await load();setError(message);}}/>
      </Stack></TableActionsCell></TableRow>)}{!loading&&!visible.length&&<TableStatusRow colSpan={7} languageCode={languageCode} state="empty"/>}</TableBody>
    </Table></TableContainer>
   </HierarchyPanel>
  </PageContentStack>
  <Dialog open={Boolean(usageRow)} onClose={()=>setUsageRow(null)} fullWidth maxWidth="xs"><DialogTitle>{usageRow?.code} · {usageText.details}</DialogTitle><DialogContent>{usageRow?.transactionUsage?<Table data-table-kind="summary" size="small"><TableBody>{usageEntries(usageRow).map(item=><TableRow key={item.key}><TableCell>{item.label}</TableCell><TableCell align="right">{usageCountLabel(item.count,languageCode)}</TableCell></TableRow>)}</TableBody></Table>:<Typography>{usageText.unavailable}</Typography>}</DialogContent><DialogActions><Button onClick={()=>setUsageRow(null)}>{(accountingCompactText[languageCode]||accountingCompactText.en).close}</Button></DialogActions></Dialog>
  <Dialog open={Boolean(form)} onKeyDown={navigationKeyDown} onClose={(event,reason)=>{if(reason==='escapeKeyDown'&&pickerOpen){closePicker();return;}if(!saving)setForm(null);}} fullWidth maxWidth={pickerOpen?'xl':'md'} slotProps={{paper:{sx:{maxHeight:'calc(100dvh - 48px)',transition:theme=>theme.transitions.create('max-width',{duration:panelDuration,easing:theme.transitions.easing.easeInOut})}}}}>
   <DialogTitle sx={{display:'flex',alignItems:'center',gap:1}}><Box sx={{flex:1,minWidth:0}}>{form?.id?dialogTitle('baseCodeEdit',languageCode):text.add}</Box>{form?.id&&<Stack direction="row" alignItems="center" spacing={.5} data-accounting-navigation>
    <IconButton aria-label={navigationText.previous} title={navigationText.previous+' (←)'} disabled={saving||loading||showPicker||currentIndex<=0} onClick={()=>navigate(-1)}><ChevronLeftIcon/></IconButton>
    <Typography variant="caption" sx={{whiteSpace:'nowrap'}}>{currentIndex>=0?`${currentIndex+1} / ${visible.length}`:''}</Typography>
    <IconButton aria-label={navigationText.next} title={navigationText.next+' (→)'} disabled={saving||loading||showPicker||currentIndex<0||currentIndex>=visible.length-1} onClick={()=>navigate(1)}><ChevronRightIcon/></IconButton>
   </Stack>}</DialogTitle>
   <DialogContent dividers>{navigationNotice&&<Typography role="status" color="warning.main" sx={{mb:2}}>{navigationNotice}</Typography>}{form&&<Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:pickerOpen?'minmax(0,1fr) 380px':'minmax(0,1fr) 0px'},columnGap:{xs:0,md:pickerOpen?2.5:0},rowGap:2.5,alignItems:'start',overflowX:'clip',transition:theme=>theme.transitions.create(['grid-template-columns','column-gap'],{duration:panelDuration,easing:theme.transitions.easing.easeInOut})}}>{error&&<Alert severity="error" sx={{gridColumn:'1 / -1'}}>{error}</Alert>}<Stack spacing={1.5} sx={{py:1,minWidth:0,display:{xs:showPicker?'none':'flex',md:'flex'}}}>
    <Box data-accounting-identity-row sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'120px minmax(0,1fr)'},gap:1.5,alignItems:'start'}}>
    <TextField required label={text.code} fullWidth value={form.code} disabled={saving} onChange={event=>setForm({...form,code:event.target.value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,3)})}/>
    <LocalizedNameFields value={form} languageCode={languageCode} disabled={saving} onChange={(key,value)=>setForm(current=>({...current,[key]:value}))}/>
    </Box>
    <Box data-accounting-unit-direction-row sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:materialEnabled?'repeat(2,minmax(0,1fr))':'minmax(0,1fr)'},gap:1.5,alignItems:'start'}}>
    {materialEnabled&&<Box sx={{flex:1,minWidth:0}}><ExpenseLookupField label={representativeText.representative} required options={representativeOptions} value={representative} onChange={unit=>setForm(current=>({...current,materialSettings:{...current.materialSettings,representativeUnitId:unit?.id}}))} disabled={saving||!units} languageCode={languageCode} getCode={unit=>unit.code} getOptionLabel={unit=>name(unit)} columns={[{key:'unit',label:representativeText.representative,value:unit=>name(unit)}]}/>{unitError&&<Alert cause={noticeUnitErrorCause} languageCode={languageCode} severity="error">{text.error}</Alert>}{unitError&&<Button onClick={()=>setUnitRetry(n=>n+1)}>{({ko:'재시도',vi:'Thử lại'})[languageCode]||'Retry'}</Button>}</Box>}
    <TextField select id="accounting-cash-direction" fullWidth size="small" label={directionText.label} value={form.cashDirection||'BOTH'} disabled={saving} helperText={directionText.hint} onChange={event=>setForm(current=>({...current,cashDirection:event.target.value}))}>{['IN','OUT','BOTH'].map(value=><MenuItem key={value} value={value}>{directionText[value]}</MenuItem>)}</TextField>
    </Box>
    {form.legacyUsageDisabled&&<Typography variant="caption" color="text.secondary">{languageCode==='ko'?'기존 사용 중지 설정 유지':languageCode==='vi'?'Giữ cài đặt ngừng sử dụng hiện có':'Existing disabled setting preserved'}</Typography>}
    <SelectionSummaryRow compact data-accounting-summary="subtypes" title={text.industry+((!form.id||form.isActive)?' *':'')} action={<Button id="accounting-subtype-toggle" size="small" startIcon={<ViewSidebarOutlinedIcon/>} disabled={saving} aria-label={subtypePicker.title} aria-expanded={pickerOpen&&panelKind==='SUBTYPE'} aria-controls={pickerOpen&&panelKind==='SUBTYPE'?'accounting-subtype-panel':undefined} onClick={()=>togglePanel('SUBTYPE')}>{subtypePicker.select}</Button>}>{options.filter(row=>form.industryIds.includes(row.id)).map(row=><Tooltip key={row.id} title={name(roles.find(role=>role.id===row.partnerRoleId))}><Chip size="small" label={name(row)} disabled={saving} sx={{maxWidth:'100%',height:28,borderRadius:1}} onDelete={()=>setForm(current=>({...current,industryIds:current.industryIds.filter(id=>id!==row.id)}))}/></Tooltip>)}{!form.industryIds.length&&<Typography variant="body2" color="text.secondary">&mdash;</Typography>}</SelectionSummaryRow>
    <SelectionSummaryRow compact data-accounting-summary="inputs" title={inputsText.inputs} action={<Button id="accounting-input-toggle" size="small" startIcon={<ViewSidebarOutlinedIcon/>} disabled={saving} aria-label={inputsText.inputs} aria-expanded={pickerOpen&&panelKind==='INPUT'} aria-controls={pickerOpen&&panelKind==='INPUT'?'accounting-input-panel':undefined} onClick={()=>togglePanel('INPUT')}>{subtypePicker.select}</Button>}>{activeInputs.map(key=><Chip key={key} size="small" variant="outlined" sx={{height:28,borderRadius:1}} label={((ITEM_ATTRIBUTE_TEXT[languageCode]||ITEM_ATTRIBUTE_TEXT.en)[key]||inputsText[key]).replace(/ \uC785\uB825$| input$|^Nh\u1EADp /g,'')+' \u00b7 '+inputsText.REQUIRED}/>)}{!activeInputs.length&&<Typography variant="body2" color="text.secondary">{inputsText.HIDDEN}</Typography>}</SelectionSummaryRow>
    {materialEnabled&&<SelectionSummaryRow compact data-accounting-summary="master" title={materialText.title} action={<Button id="accounting-master-toggle" size="small" startIcon={<ViewSidebarOutlinedIcon/>} disabled={saving} aria-label={materialText.title} aria-expanded={pickerOpen&&panelKind==='MASTER'} onClick={()=>togglePanel('MASTER')}>{subtypePicker.select}</Button>}>{Object.entries(masterInputModes(materialForm)).filter(([,mode])=>mode==='REQUIRED').map(([key])=><Chip key={key} size="small" variant="outlined" sx={{height:28,borderRadius:1}} label={materialText[key]}/>)}<Chip size="small" variant="outlined" sx={{height:28,borderRadius:1}} label={materialText.unit}/></SelectionSummaryRow>}
   </Stack><Slide direction="left" in={pickerOpen} timeout={panelDuration} mountOnEnter unmountOnExit onExited={()=>{setPickerExiting(false);document.getElementById(panelKind==='SUBTYPE'?'accounting-subtype-toggle':panelKind==='MASTER'?'accounting-master-toggle':'accounting-input-toggle')?.focus();}}><Box sx={{position:{md:'sticky'},top:0,minWidth:0,width:'100%',overflow:'hidden'}}>{panelKind!=='SUBTYPE'?<AccountingInputPanel masterOnly={panelKind==='MASTER'} materialEligibilityControlled value={materialForm} onChange={setForm} onClose={closePicker} disabled={saving} languageCode={languageCode}/>:<AccountingSubtypePanel options={options} roles={roles} value={form.industryIds} onChange={industryIds=>setForm(current=>({...current,industryIds}))} onClose={closePicker} disabled={saving} languageCode={languageCode}/>}</Box></Slide></Box>}</DialogContent>
   <DialogActions sx={{px:3,py:2}}><SaveButton loading={saving} onClick={save} disabled={saving||!form||!/^[A-Z]{3}$/.test(form.code)||(!form.industryIds.length&&(!form.id||form.isActive))||!hasLocalizedName(form)||(materialEnabled&&(!units||!representative))}>{text.save}</SaveButton></DialogActions>
  </Dialog>
 </AppPageContainer>;
}
