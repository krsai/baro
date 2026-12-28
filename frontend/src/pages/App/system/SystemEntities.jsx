import {PageResultTable} from '../../../components/ResultViewport';
import useSearchDelay from '../../../hooks/useSearchDelay';
import {classificationWarning} from '../../../utils/warningDetails.mjs';
import {explainUserNotice} from '../../../utils/userNotice';
import {formatNumericValue} from '../../../utils/numericPresentation.mjs';
import {TableActionsCell} from '../../../components/TableActions';
import {getRowActionsLabel} from '../../../constants/rowActions';
import Dialog from '../../../components/AppDialog';
import ListPagination from '../../../components/ListPagination';
import TableStatusRow from '../../../components/TableStatusRow';
import {dialogTitle} from '../../../constants/dialogTitles';
import SearchPanel from '../../../components/SearchPanel';
import SearchInput from '../../../components/SearchInput';
import {companyDocumentContactError} from '../../../constants/companyDocumentContact';
import React,{useEffect,useRef,useState} from 'react';
import {Button,Checkbox,DialogActions,DialogContent,DialogTitle,FormControlLabel,LinearProgress,MenuItem,Paper,Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Tooltip,Typography} from '@mui/material';
import Alert from "../../../components/AppNotice";
import AppPageContainer from '../../../components/AppPageContainer';
import SaveButton from '../../../components/SaveButton';
import DeleteActionButton from '../../../components/DeleteActionButton';
import PartnerProfileFields from '../../../components/PartnerProfileFields';
import PartnerClassificationFields from '../../../components/PartnerClassificationFields';
import {useLanguage} from '../../../context/LanguageContext';
import {useAppActions} from '../../../context/AppContext';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../../../utils/apiClient';
import {classificationComplete,classificationSummary} from '../../../utils/partnerClassification.mjs';
import {emitWorkspaceDataChanged} from '../../../utils/workspaceDataEvents';
import {businessLegalFormText} from '../../../constants/businessLegalForm';
import {systemEntityText} from '../../../constants/systemEntities';

const path='/system/entities';
const profileKeys=['name','nameKo','nameVi','code','partyKind','businessLegalForm','businessNumber','country','countryCode','address','email','isActive'];
const draftFor=detail=>({profile:{...Object.fromEntries(profileKeys.map(key=>[key,detail.entity[key]??''])),contactName:detail.entity.representative||'',contactPhone:detail.entity.phone||''},scopes:detail.classifications.map(scope=>({...scope,classification:{...scope.classification}}))});
const snapshot=draft=>JSON.stringify(draft);
export default function SystemEntities(){
 const {languageCode}=useLanguage(),t=systemEntityText[languageCode]||systemEntityText.en,legal=businessLegalFormText[languageCode]||businessLegalFormText.en,{showNotification}=useAppActions();
 const searchDelay=useSearchDelay();
 const [query,setQuery]=useState(''),[status,setStatus]=useState('all'),[page,setPage]=useState(0),[reload,setReload]=useState(0),[data,setData]=useState({rows:[],total:0}),[catalogue,setCatalogue]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [detail,setDetail]=useState(null),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[deletion,setDeletion]=useState(null);
 const baseline=useRef(''),request=useRef(null),mounted=useRef(true),loadSerial=useRef(0),mutation=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;loadSerial.current++;};},[]);
 const dirty=!!draft&&snapshot(draft)!==baseline.current;useUnsavedChanges(dirty);
 const message=e=>companyDocumentContactError(e,languageCode,String(e.message).includes('STALE_EDIT')||e.message==='PARTNER_CLASSIFICATION_CHANGED'?t.changed:e.message==='ENTITY_IN_USE'?t.used:e.message==='ENTITY_SHARED_IDENTITY_LOCKED'?t.identityLocked:e.message==='ENTITY_CODE_CONFLICT'?t.conflict:e.status===403?t.denied:e.status===400?t.invalid:t.failed);
 useEffect(()=>{let live=true;const timer=setTimeout(()=>{setLoading(true);setError('');requestJSON(path+buildQueryString({q:query,status,page}),{skipCache:true}).then(result=>{if(live)setData(result);}).catch(e=>{if(live)setError(explainUserNotice(e, message(e), languageCode));}).finally(()=>{if(live)setLoading(false);});},searchDelay(query,200));return()=>{live=false;clearTimeout(timer);};},[query,status,page,reload]);
 useEffect(()=>{let live=true;requestJSON(path+'/catalogue',{skipCache:true}).then(value=>{if(live)setCatalogue(value);}).catch(e=>{if(live)setError(explainUserNotice(e, message(e), languageCode));});return()=>{live=false;};},[]);
 const open=async(id,remove=false)=>{const serial=++loadSerial.current;setBusy(true);try{const value=await requestJSON(path+'/'+id,{skipCache:true});if(!mounted.current||serial!==loadSerial.current)return;if(remove){if(!value.canDelete){showNotification(t.used,'warning');return;}setDeletion(value);}else{const next=draftFor(value);baseline.current=snapshot(next);setDraft(next);setDetail(value);request.current=null;}}catch(e){if(mounted.current&&serial===loadSerial.current)showNotification(explainUserNotice(e, message(e), languageCode),'error');}finally{if(mounted.current&&serial===loadSerial.current)setBusy(false);}};
 const close=()=>{loadSerial.current++;setDetail(null);setDraft(null);request.current=null;};
 const save=async()=>{
  if(mutation.current||!dirty)return;
  const changedScopes=draft.scopes.filter((scope,index)=>JSON.stringify(scope.classification.industryIds)!==JSON.stringify(detail.classifications[index].classification.industryIds));
  const invalidScopes=changedScopes.filter(scope=>!classificationComplete(scope.classification));if(invalidScopes.length){showNotification(classificationWarning(invalidScopes.map(scope=>name(scope.owner)),languageCode),'warning');return;}
  const profile={...Object.fromEntries(profileKeys.map(key=>[key,draft.profile[key]===''?null:draft.profile[key]])),representative:draft.profile.contactName||null,phone:draft.profile.contactPhone||null};
  const changedProfile=Object.fromEntries(Object.entries(profile).filter(([key,value])=>value!==(detail.entity[key]??null)));
  const body={revision:detail.revision,profile:changedProfile,classifications:changedScopes.map(scope=>({orgId:scope.orgId,entityId:scope.entityId,revision:scope.classification.revision,industryIds:scope.classification.industryIds}))};
  const hash=JSON.stringify(body);if(request.current?.hash!==hash)request.current={hash,body:{...body,clientKey:crypto.randomUUID()}};
  mutation.current=true;setBusy(true);try{const result=await requestJSON(path+'/'+detail.requested.id,{method:'PUT',body:JSON.stringify(request.current.body)});if(!mounted.current)return;const next=draftFor(result);baseline.current=snapshot(next);setDraft(next);setDetail(result);request.current=null;setReload(n=>n+1);showNotification(t.saved,'success');for(const orgId of new Set([result.entity.id,...result.classifications.map(scope=>scope.orgId)]))emitWorkspaceDataChanged({orgId,source:'system-entities',topics:['partners','customers','company-profile','company-industries']});}catch(e){if(mounted.current)showNotification(explainUserNotice(e, message(e), languageCode),'error');}finally{mutation.current=false;if(mounted.current)setBusy(false);}
 };
 const remove=async()=>{if(mutation.current||!deletion)return;mutation.current=true;setBusy(true);try{await requestJSON(path+'/'+deletion.requested.id,{method:'DELETE',body:JSON.stringify({clientKey:crypto.randomUUID(),revision:deletion.revision})});if(!mounted.current)return;setDeletion(null);close();setReload(n=>n+1);showNotification(t.deleted,'success');}catch(e){if(mounted.current)showNotification(explainUserNotice(e, message(e), languageCode),'error');}finally{mutation.current=false;if(mounted.current)setBusy(false);}};
 const usage=value=>(value.usage||[]).map(row=>(t.usage[row.kind]||t.usage.other)+' '+row.count).join(', ');
 const name=row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||'—';
 return <AppPageContainer title={t.title}><Stack spacing={2}>
  <SearchPanel onReset={()=>{setQuery('');setStatus('all');setPage(0);}} search={<SearchInput placeholder={t.search} inputProps={{'aria-label':t.search}} value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/>} filters={<TextField select size="small" label={t.status} value={status} onChange={event=>{setStatus(event.target.value);setPage(0);}}>{['all','active','inactive'].map(value=><MenuItem key={value} value={value}>{t[value]}</MenuItem>)}</TextField>}/>
  {error&&<Alert severity="error">{error}</Alert>}{loading&&<LinearProgress/>}
  <Paper variant="outlined"><PageResultTable><Table data-table-kind="review" size="small" data-testid="system-entities-table"><TableHead><TableRow>{[t.status,t.code,t.name,t.owner,t.industry,getRowActionsLabel(languageCode)].map((label,index)=><TableCell key={index}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{data.rows.map(row=><TableRow key={row.id} hover><TableCell>{row.isActive?t.active:t.inactive}</TableCell><TableCell>{row.code||'—'}</TableCell><TableCell>{name(row)}<Typography variant="caption" display="block" color="text.secondary">{row.businessNumber}</Typography></TableCell><TableCell>{row.subscriber?t.subscriber:name(row.owner)}</TableCell><TableCell>{row.classifications.map(value=>classificationSummary(value,languageCode)).filter(Boolean).join(' · ')||'—'}</TableCell><TableActionsCell languageCode={languageCode} data-table-actions><Stack direction="row" spacing={1}><Button size="small" disabled={busy} onClick={()=>open(row.id)}>{t.edit}</Button><Tooltip title={row.canDelete?t.remove:t.used+' '+usage(row)}><span><DeleteActionButton aria-label={t.remove+' '+name(row)} disabled={busy||!row.canDelete} onClick={()=>open(row.id,true)}/></span></Tooltip></Stack></TableActionsCell></TableRow>)}{!data.rows.length&&<TableStatusRow colSpan={6} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={()=>setReload(v=>v+1)}/>}</TableBody></Table></PageResultTable><ListPagination languageCode={languageCode} onPrevious={()=>setPage(n=>n-1)} onNext={()=>setPage(n=>n+1)} previousDisabled={page===0||loading} nextDisabled={(page+1)*50>=data.total||loading} previousLabel={t.previous} nextLabel={t.next} leading={<Typography align="right" variant="caption">{formatNumericValue(data.total)}</Typography>}><Typography variant="caption">{page+1} / {Math.max(1,Math.ceil(data.total/50))}</Typography></ListPagination></Paper>
  <Dialog open={!!detail} onClose={()=>{if(!busy&&!dirty)close();}} fullWidth maxWidth="lg"><DialogTitle>{dialogTitle('companyEdit',languageCode)} · {name(detail?.entity)}</DialogTitle><DialogContent>{draft&&<Stack spacing={2} sx={{pt:1}}>
   {detail.requested.id!==detail.entity.id&&<Typography variant="body2" color="text.secondary">{t.shared}: {name(detail.entity)}</Typography>}
   <PartnerProfileFields documentDefaults hideGuidance value={draft.profile} onChange={(key,value)=>setDraft(current=>({...current,profile:{...current.profile,[key]:value}}))} fieldLocks={detail.identityLocked?['code','businessNumber','country']:[]} disabled={busy} languageCode={languageCode}/>
   <Stack direction="row" spacing={2} alignItems="center"><TextField select size="small" label={legal.label} value={draft.profile.businessLegalForm||''} disabled={busy} sx={{width:240}} onChange={event=>setDraft(current=>({...current,profile:{...current.profile,businessLegalForm:event.target.value}}))}><MenuItem value="">{legal.empty}</MenuItem>{['CORPORATION','SOLE_PROPRIETOR'].map(value=><MenuItem key={value} value={value}>{legal[value]}</MenuItem>)}</TextField><FormControlLabel control={<Checkbox checked={draft.profile.isActive} disabled={busy} onChange={event=>setDraft(current=>({...current,profile:{...current.profile,isActive:event.target.checked}}))}/>} label={t.active}/></Stack>
   {draft.scopes.map((scope,index)=><Paper variant="outlined" key={scope.orgId} sx={{p:2}}>{draft.scopes.length>1&&<Typography variant="subtitle2" sx={{mb:2}}>{t.scope}: {name(scope.owner)}</Typography>}<PartnerClassificationFields inline deriveRoles catalogue={catalogue} value={scope.classification} orgId={scope.orgId} enabled={!!catalogue} disabled={busy||!catalogue} languageCode={languageCode} onChange={classification=>setDraft(current=>({...current,scopes:current.scopes.map((row,i)=>i===index?{...row,classification}:row)}))}/></Paper>)}
  </Stack>}</DialogContent><DialogActions><SaveButton loading={busy} disabled={!dirty||!catalogue} onClick={save}>{t.save}</SaveButton></DialogActions></Dialog>
  <Dialog open={!!deletion} onClose={()=>{if(!busy)setDeletion(null);}} fullWidth maxWidth="xs"><DialogTitle>{dialogTitle('companyDelete',languageCode)}</DialogTitle><DialogContent><Typography>{t.confirm}</Typography><Typography fontWeight={700} sx={{mt:1}}>{name(deletion?.requested)}</Typography></DialogContent><DialogActions><Button color="error" variant="contained" disabled={busy} onClick={remove}>{t.remove}</Button></DialogActions></Dialog>
 </Stack></AppPageContainer>;
}
