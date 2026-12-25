import {approvalOrderWarning} from '../../utils/warningDetails.mjs';
import {explainUserNotice} from '../../utils/userNotice';
import {approvalDefaultsText} from '../../constants/approvalDefaults';
import {inventoryApprovalText} from '../../constants/inventoryApproval';
import {workTimeText} from '../../constants/workTime';
import {useLocation} from 'react-router-dom';
import WorkTimeApprovalSettings from '../../components/WorkTimeApprovalSettings';
import {ledgerApprovalBands} from '../../utils/ledgerApprovalBands.mjs';
import Add from '@mui/icons-material/Add';
import React,{useEffect,useRef,useState} from 'react';
import {Button,MenuItem,Stack,TextField,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import {approvalSubjectText} from '../../constants/approvalSubjects';
import {changeApprovalText} from '../../constants/changeApprovals';
import {approvalBandText} from '../../constants/approvalBands';
import ApprovalRuleEditor,{approvalRuleText} from '../../components/ApprovalRuleEditor';
import AppPageContainer from '../../components/AppPageContainer';
import SaveButton from '../../components/SaveButton';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {approvalSettingsText} from '../../constants/approvalSettings';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import {approvalBandOrderErrors,cleanApprovalBands,invalidApprovalBands} from '../../utils/approvalBands.mjs';
import {approvalMenuOptions} from '../../utils/approvalMenuOptions';
import {initialChoice} from '../../utils/initialChoice.mjs';
import {useNavigationMenu} from '../../context/MenuBlueprintContext';
import ApprovalParticipationSettings from '../../components/ApprovalParticipationSettings';

const keyFor=(menu,operation)=>menu+':'+operation;
const registrationFor=(menu,operation)=>menu==='BANK_LEDGER'&&operation==='CREATE';
const formFrom=(settings,registration)=>{
 if(!settings)throw new Error('INVALID_APPROVAL_SETTINGS');
 const scope=settings.drafterScope?{drafterScope:settings.drafterScope}:{};
 if(Array.isArray(settings.stages))return {revision:settings.revision||0,drafterRoles:settings.drafterRoles,...scope,...(settings.proxyRoles?{proxyRoles:settings.proxyRoles}:{}),stages:settings.stages};
 if(Array.isArray(settings.approverIds))return {revision:settings.revision||0,drafterRoles:settings.drafterRoles,...scope,proxyRoles:settings.proxyRoles,approverIds:settings.approverIds,...(settings.legacyStages?{legacyStages:settings.legacyStages}:{})};
 return {...(registration?{version:2}:{}),kind:registration?'BANK_LEDGER':'EXPENSE',drafterScope:settings.drafterScope||{role:'ALL',gradeId:null},limits:settings.limits,rules:registration?ledgerApprovalBands(settings):settings.rules||[],revision:settings.revision||0};
};
const invalidInventory=entry=>!entry.form.drafterRoles?.length||Boolean(entry.form.drafterScope?.gradeId&&!entry.data?.grades?.some(row=>row.id===entry.form.drafterScope.gradeId))||(entry.form.stages?entry.form.stages.some(stage=>!['ADMIN','ACCOUNTANT','OPERATOR'].includes(stage.role)||stage.gradeMatch!=='ANY'&&!stage.gradeId):!Array.isArray(entry.form.approverIds)||entry.form.approverIds.some(id=>!id)||new Set(entry.form.approverIds).size!==entry.form.approverIds.length);
const invalidEntry=entry=>{return ['WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(entry.menu)?invalidInventory(entry):invalidApprovalBands(entry.form.rules);};
const dirtyEntry=entry=>Boolean(entry?.form&&JSON.stringify(entry.form)!==entry.initial);

export default function ApprovalSettings({systemDefaults=false}){const {activeOrgId}=useAuth();return <CompanyApprovalSettings key={String(systemDefaults)+activeOrgId} activeOrgId={activeOrgId} systemDefaults={systemDefaults}/>;}
function CompanyApprovalSettings({activeOrgId,systemDefaults}){
 const authState=useAuth(),navigation=useNavigationMenu(),availableMenus=approvalMenuOptions(authState,systemDefaults,navigation);
 const location=useLocation();
 const {languageCode}=useLanguage(),{showNotification}=useAppActions();
 const t=approvalSettingsText[languageCode]||approvalSettingsText.en,subject=approvalSubjectText[languageCode]||approvalSubjectText.en,actionText=changeApprovalText[languageCode]||changeApprovalText.en,messages=approvalRuleText[languageCode]||approvalRuleText.en;
 const [selectedMenu,setMenu]=useState(()=>new URLSearchParams(location.search).get('menu')||''),[entries,setEntries]=useState({}),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const menu=initialChoice(availableMenus,{requested:selectedMenu});
 useEffect(()=>{setMenu(new URLSearchParams(location.search).get('menu')||'');},[location.key,location.search]);
 const operations=!menu?[]:menu==='MATERIAL'?['CREATE']:['CREATE','UPDATE','DELETE'];
 const lock=useRef(false),scope=useRef(activeOrgId),live=useRef(true);scope.current=activeOrgId;
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let alive=true;setLoading(true);
  Promise.all(operations.map(async operation=>{
   const key=keyFor(menu,operation),registration=registrationFor(menu,operation),path=(systemDefaults?'/system-approval-action-settings':'/approval-action-settings')+buildQueryString({orgId:activeOrgId,menu,operation,accessSettings:1});
   try{const data=await requestJSON(path,{skipCache:true}),form=formFrom(data.settings,registration);if(alive)setEntries(current=>{const previous=current[key];return {...current,[key]:{menu,operation,data,form:dirtyEntry(previous)?previous.form:form,initial:dirtyEntry(previous)?previous.initial:JSON.stringify(form),error:''}};});}
   catch{if(alive)setEntries(current=>({...current,[key]:{...current[key],menu,operation,error:t.error}}));}
  })).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[activeOrgId,menu,reload,systemDefaults]);
 const dirty=Object.values(entries).filter(dirtyEntry);
 useUnsavedChanges(dirty.length>0);
 useWorkspaceRefreshOnEvent({orgId:systemDefaults?'SYSTEM':activeOrgId,topics:['approval-settings','work-time-policy'],isBlocked:saving||dirty.length>0,
  shouldHandle:event=>event.source!=='approval-settings-save',onRefresh:()=>setReload(value=>value+1)});
 const update=(operation,patch)=>{setError('');setEntries(current=>{const key=keyFor(menu,operation),entry=current[key];if(!entry?.form)return current;return {...current,[key]:{...entry,form:{...entry.form,...patch}}};});};
 const disabled=saving||loading,invalid=dirty.some(entry=>!availableMenus.includes(entry.menu)||invalidEntry(entry)||!entry.data?.canEdit||entry.error);
 const save=async()=>{
  if(lock.current||disabled||!dirty.length||invalid)return;lock.current=true;setSaving(true);setError('');const orgId=activeOrgId;
  const changes=dirty.map(entry=>({menu:entry.menu,operation:entry.operation,settings:['WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(entry.menu)?entry.form:{...entry.form,stageAuthorityVersion:1,rules:cleanApprovalBands(entry.form.rules)}}));
  try{const result=await requestJSON((systemDefaults?'/system-approval-action-settings/batch':'/approval-action-settings/batch')+buildQueryString({orgId}),{method:'PUT',body:JSON.stringify({changes})});if(!live.current||scope.current!==orgId)return;
   const expected=new Map(changes.map(row=>[keyFor(row.menu,row.operation),row.settings.revision+1]));
   if(!Array.isArray(result?.saved)||result.saved.length!==changes.length||new Set(result.saved.map(row=>keyFor(row.menu,row.operation))).size!==changes.length||result.saved.some(row=>!expected.has(keyFor(row.menu,row.operation))||expected.get(keyFor(row.menu,row.operation))!==row.settings?.revision))throw new Error('INVALID_APPROVAL_SETTINGS');
   const saved=result.saved.map(row=>({...row,form:formFrom(row.settings,registrationFor(row.menu,row.operation))}));
   setEntries(current=>{const next={...current};for(const row of saved){const key=keyFor(row.menu,row.operation),entry=next[key],form=row.form;next[key]={...entry,data:{...entry.data,settings:{...entry.data.settings,...row.settings,source:systemDefaults?'SYSTEM':row.settings.source||'LOCAL'}},form,initial:JSON.stringify(form),error:''};}return next;});
   const workTimeTopics=saved.some(row=>row.menu==='WORK_TIME')?['work-time-policy','work-time','payroll-sources']:[];
   showNotification(t.saved,'success');emitWorkspaceDataChanged({orgId,source:'approval-settings-save',topics:['approval-settings','expense-approval-settings',...workTimeTopics]});setReload(value=>value+1);
  }catch(failure){if(live.current&&scope.current===orgId)setError(explainUserNotice(failure, ['APPROVAL_SETTINGS_CHANGED','WORK_TIME_POLICY_CHANGED'].includes(failure.message)?messages.changed:messages.error, languageCode));}finally{lock.current=false;if(live.current)setSaving(false);}
 };
 return <AppPageContainer title={systemDefaults?(approvalDefaultsText[languageCode]||approvalDefaultsText.en).system:t.title} titleActions={<Stack alignItems="flex-end" spacing={.5}><Stack direction="row" alignItems="center" spacing={1}>{!systemDefaults&&<ApprovalParticipationSettings key={activeOrgId} orgId={activeOrgId} languageCode={languageCode} disabled={saving||!Object.values(entries).some(entry=>entry.data?.canEdit)} onSaved={()=>setReload(value=>value+1)}/>}<SaveButton loading={saving} disabled={disabled||!dirty.length||invalid} onClick={save}>{t.save}</SaveButton></Stack></Stack>} contentSx={{flex:1,minWidth:0}}>
  <Stack spacing={3} data-testid="approval-settings-page" sx={{width:'100%',maxWidth:'none',minWidth:0,flex:1}}>
   <TextField select size="small" label={subject.label} value={menu} disabled={saving||!availableMenus.length} onChange={event=>{setMenu(event.target.value);setError('');}} sx={{width:{xs:'100%',sm:320}}}>{availableMenus.map(key=><MenuItem key={key} value={key}>{key==='MATERIAL'?(approvalDefaultsText[languageCode]||approvalDefaultsText.en).material:key==='INVENTORY'?(inventoryApprovalText[languageCode]||inventoryApprovalText.en).title:key==='WORK_TIME'?(workTimeText[languageCode]||workTimeText.en).title:actionText[key]}</MenuItem>)}</TextField>
   {error&&<Alert severity="error">{error}</Alert>}
   {operations.map(operation=><ApprovalOperationSettings key={keyFor(menu,operation)} entry={entries[keyFor(menu,operation)]} menu={menu} operation={operation} disabled={disabled} onChange={patch=>update(operation,patch)} onReload={()=>setReload(value=>value+1)} languageCode={languageCode} systemDefaults={systemDefaults}/>)}
  </Stack>
 </AppPageContainer>;
}

function ApprovalOperationSettings({entry,menu,operation,disabled,onChange,onReload,languageCode,systemDefaults}){
 const t=approvalSettingsText[languageCode]||approvalSettingsText.en,band=approvalBandText[languageCode]||approvalBandText.en,messages=approvalRuleText[languageCode]||approvalRuleText.en,actions=changeApprovalText[languageCode]||changeApprovalText.en;
 const {activeOrgId}=useAuth(),{showNotification}=useAppActions();
 const defaults=approvalDefaultsText[languageCode]||approvalDefaultsText.en;
 const [sourceBusy,setSourceBusy]=useState(false),[sourceError,setSourceError]=useState('');
 const editor=useRef(null),[editorError,setEditorError]=useState(''),form=entry?.form,data=entry?.data,locked=disabled||!data?.canEdit||!!entry?.error,registration=registrationFor(menu,operation);
 const changeSource=async()=>{setSourceBusy(true);setSourceError('');try{await requestJSON('/approval-action-settings/source'+buildQueryString({orgId:activeOrgId}),{method:'PUT',body:JSON.stringify({menu,operation,revision:form.revision,mode:data.settings.source==='SYSTEM'?'LOCAL':'DEFAULT'})});showNotification(defaults.saved,'success');onReload();}catch (noticeFailure){setSourceError(explainUserNotice(noticeFailure, defaults.error, languageCode));}finally{setSourceBusy(false);}};
 const sourceControl=data?.settings?.synchronized?null:!systemDefaults&&data&&<Stack direction="row" spacing={1} alignItems="center"><Typography variant="caption" color="text.secondary">{data.settings.source==='SYSTEM'?defaults.system:defaults.local}</Typography>{data.canEdit&&<Button data-approval-source disabled={locked||sourceBusy||dirtyEntry(entry)} onClick={changeSource}>{data.settings.source==='SYSTEM'?defaults.useLocal:defaults.useDefault}</Button>}</Stack>;
 if(['WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(menu))return <Stack component="section" aria-label={actions[operation]} data-approval-operation={operation} spacing={2}>{sourceControl}{sourceError&&<Alert severity="error">{sourceError}</Alert>}{['WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(menu)&&<Typography component="h2" variant="h6">{actions[operation]}</Typography>}{entry?.error&&<Alert severity="error" action={<Button onClick={onReload}>{t.title}</Button>}>{entry.error}</Alert>}{menu==='WORK_TIME'&&operation!=='CREATE'&&<Typography variant="body2" color="text.secondary">{(workTimeText[languageCode]||workTimeText.en).adminOnly}</Typography>}{menu==='SHIPPING'&&form?.stages?.length>0&&<Typography variant="body2" color="text.secondary">{actions.shippingAdminRequired}</Typography>}{form&&<WorkTimeApprovalSettings emptyLineLabel={menu==='SHIPPING'?(changeApprovalText[languageCode]||changeApprovalText.en).shippingAdminRequired:undefined} roleGradeStages={['INVENTORY','MATERIAL','SHIPPING'].includes(menu)||(systemDefaults||data?.settings?.synchronized)&&menu==='WORK_TIME'?(form.stages||form.legacyStages||[]):undefined} grades={data?.grades||[]} onStagesChange={stages=>onChange({stages,approverIds:undefined,legacyStages:undefined})} showProxy={!['INVENTORY','MATERIAL','SHIPPING'].includes(menu)} form={form} managers={data?.managers||[]} onChange={onChange} disabled={locked} languageCode={languageCode}/>}</Stack>;
 return <Stack component="section" aria-label={actions[operation]} data-approval-operation={operation} spacing={2} sx={{minWidth:0}}>
  <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography component="h2" variant="h6">{actions[operation]}</Typography>{sourceControl}</Stack>{sourceError&&<Alert severity="error">{sourceError}</Alert>}
  {(entry?.error||editorError)&&<Alert severity="error" action={<Button onClick={onReload}>{t.title}</Button>}>{entry?.error||editorError}</Alert>}
  {form&&approvalBandOrderErrors(form.rules).size>0&&<Alert severity="warning">{approvalOrderWarning(form.rules,languageCode)}</Alert>}
  {form&&<ApprovalRuleEditor allowGradeRange ref={editor} rules={form.rules} drafterScope={form.drafterScope} onScopeChange={(drafterScope,rules)=>onChange({drafterScope,rules})} settings={{...data.settings,limits:form.limits}} grades={data.grades} onChange={rules=>onChange({rules})} disabled={locked} languageCode={languageCode} headerActions={<Button startIcon={<Add/>} disabled={locked} sx={{whiteSpace:'nowrap'}} onClick={()=>{if(editor.current?.addCondition()===false)setEditorError(messages.error);}}>{band.addCondition}</Button>}/>}
  {data&&!data.canEdit&&<Alert severity="info">{t.readonly}</Alert>}
 </Stack>;
}
