import {PageResultTable} from '../../components/ResultViewport';
import {explainUserNotice} from '../../utils/userNotice';
import {formatNumericValue} from '../../utils/numericPresentation.mjs';
import NumericTextField from '../../components/NumericTextField';
import VolumeInput from '../../components/VolumeInput';
import Dialog from '../../components/AppDialog';
import SaveButton from '../../components/SaveButton';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import {usePageDialogs} from '../../components/PageDialogProvider';
import TableStatusRow from '../../components/TableStatusRow';
import SearchPanel from '../../components/SearchPanel';
import SearchInput from '../../components/SearchInput';
import {useAppActions} from '../../context/AppContext';
import {changeApprovalText} from '../../constants/changeApprovals';
import useWorkspaceParams from '../../hooks/useWorkspaceParams';
import {shippingText} from '../../constants/shippingRequests';
import useShippingRefresh from '../../hooks/useShippingRefresh';
import Autocomplete from '../../components/SearchableSelect';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Navigate} from 'react-router-dom';
import {Box,Button,Chip,CircularProgress,DialogActions,DialogContent,DialogTitle,MenuItem,Paper,Stack,Step,StepLabel,Stepper,Table,TableBody,TableCell,TableContainer,TableHead,TablePagination,TableRow,Tab,Tabs,TextField,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {freightText,freightError} from '../../constants/freight';
import {freightDocumentHtml,printFreightDocument,downloadFreightOriginal} from '../../utils/freightPrint';

const types=['jobs','masters','dispatches'],statuses=['DRAFT','BOOKED','IN_TRANSIT','ARRIVED','DELIVERED','CANCELLED'];
const grid={display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:2};
const blank=()=>({clientKey:crypto.randomUUID(),mode:'AIR',service:'GENERAL',houseStatus:'UNKNOWN',houseNumber:'',masterId:null,customerId:null,status:'DRAFT',data:{direction:'IMPORT',quantity:'0',unit:'PKG',weightKg:'0',cbm:'0'}});
const dateText=v=>v?new Date(v).toLocaleString():'';

export default function FreightWorkspace(){const {activeOrgId,activeOrgType}=useAuth(),[params]=useWorkspaceParams();if(activeOrgType!=='SERVICE')return <Navigate to="/shipping" replace/>;return ['masters','dispatches'].includes(params.get('type'))||params.get('view')==='operations'?<Workspace key={activeOrgId} orgId={activeOrgId}/>:<Navigate to={'/shipping'+(params.toString()?'?'+params.toString():'')} replace/>;}
export function Workspace({orgId}){
 const [detailDirty,setDetailDirty]=useState(false),[savingDetail,setSavingDetail]=useState(false);
 const dialogs=usePageDialogs();
 const {showNotification}=useAppActions();
 const {languageCode}=useLanguage(),t=freightText[languageCode]||freightText.en,[params,setParams]=useWorkspaceParams(),type=types.includes(params.get('type'))?params.get('type'):'jobs',id=params.get('id');
 const [result,setResult]=useState({rows:[],total:0}),[search,setSearch]=useState(''),[offset,setOffset]=useState(0),[reload,setReload]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState(''),[detail,setDetail]=useState(null),[editing,setEditing]=useState(null),[document,setDocument]=useState(null),[busy,setBusy]=useState(false),[packageEdit,setPackageEdit]=useState(null),[packageRows,setPackageRows]=useState([]),[packageSearch,setPackageSearch]=useState('');
 const alive=useRef(true),lock=useRef(false);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const api=useCallback((path,{query,...options}={})=>requestJSON('/freight/'+path+buildQueryString({orgId,...query}),{skipCache:true,...options}),[orgId]);
 useShippingRefresh({orgId,blocked:!!editing||!!packageEdit||busy||savingDetail||detailDirty,onRefresh:()=>setReload(value=>value+1)});
 useEffect(()=>{let live=true;const controller=new AbortController();setLoading(true);setError('');const timer=setTimeout(()=>requestJSON('/freight/'+type+buildQueryString({orgId,search,offset}),{skipCache:true,signal:controller.signal}).then(data=>{if(live)setResult(data);}).catch(e=>{if(live&&e.name!=='AbortError')setError(explainUserNotice(e, freightError(e,t), languageCode));}).finally(()=>{if(live)setLoading(false);}),200);return()=>{live=false;clearTimeout(timer);controller.abort();};},[orgId,type,search,offset,reload,t]);
 useEffect(()=>{setDetail(current=>current?.id===id?current:null);if(!id)return;let live=true;const controller=new AbortController();api(type+'/'+id,{signal:controller.signal}).then(row=>{if(live)setDetail(row);}).catch(e=>{if(live&&e.name!=='AbortError')setError(explainUserNotice(e, freightError(e,t), languageCode));});return()=>{live=false;controller.abort();};},[api,type,id,reload,t]);
 const go=async(nextType,nextId)=>{
  if(busy||savingDetail)return;
  if(detailDirty&&!await dialogs.confirm('',{purpose:'discard'}))return;
  if(nextType!==type){setSearch('');setOffset(0);setResult({rows:[],total:0});}
  setDetail(null);setError('');setDocument(null);
  setParams({type:nextType,...(nextType==='jobs'?{view:'operations'}:{}),...(nextId?{id:nextId}:{})});
 };
 const mutate=async run=>{if(lock.current||savingDetail)return;lock.current=true;setBusy(true);setError('');try{await run();if(alive.current)setReload(n=>n+1);}catch(e){if(alive.current)setError(explainUserNotice(e, freightError(e,t), languageCode));}finally{lock.current=false;if(alive.current)setBusy(false);}};
 const createDocument=kind=>mutate(async()=>{const doc=await api(type+'/'+id+'/documents',{method:'POST',body:JSON.stringify({clientKey:crypto.randomUUID(),kind,version:detail.version,revision:detail.revision})});if(alive.current)setDocument(doc);});
 const openDocument=doc=>mutate(async()=>{const full=await api('documents/'+doc.id);if(alive.current&&!downloadFreightOriginal(full))setDocument(full);});
 const startPackage=row=>{setPackageSearch('');setPackageEdit(row||{id:crypto.randomUUID(),label:'',quantity:'1',weightKg:'0',cbm:'0',dispatchId:null});};
 const packageOpen=Boolean(packageEdit);
 useEffect(()=>{if(!packageOpen)return;let live=true;const timer=setTimeout(()=>api('dispatches',{query:{search:packageSearch}}).then(result=>{if(live)setPackageRows(result.rows);}).catch(e=>{if(live)setError(explainUserNotice(e, freightError(e,t), languageCode));}),200);return()=>{live=false;clearTimeout(timer);};},[api,packageOpen,packageSearch,t]);
 const columns=type==='jobs'?[t.number,t.customer,t.houseNumber,t.master,t.mode,t.origin,t.destination,t.status]:[t.number,t.origin,t.destination,t.etd,t.eta];
 const cell=(v,numeric=false)=><TableCell align={numeric?'right':undefined}>{v===0?0:v||'—'}</TableCell>;
 return <AppPageContainer title={t.title} titleActions={<Stack direction="row" spacing={1}>{id?<><Button onClick={()=>go(type)}>{t.back}</Button></>:<Button variant="contained" onClick={()=>setEditing(blank())}>{t.new}</Button>}</Stack>}><PageContentStack>
 <Paper variant="outlined"><Tabs value={type} onChange={(_,value)=>go(value)} variant="scrollable" allowScrollButtonsMobile>{types.map(value=><Tab key={value} value={value} label={t[value]} onClick={()=>{if(value===type&&id)go(type);}}/>)}</Tabs></Paper>
 {error&&<Alert severity="error" onClose={id&&!detail?undefined:()=>setError('')}>{error}</Alert>}
 {!id?<><SearchPanel onReset={()=>{setSearch('');setOffset(0);}} search={<SearchInput placeholder={t.search} inputProps={{'aria-label':t.search}} value={search} onChange={e=>{setSearch(e.target.value);setOffset(0);}}/>} actions={<Button onClick={()=>setReload(n=>n+1)}>{t.refresh}</Button>}/><Paper variant="outlined"><PageResultTable aria-busy={loading}><Table data-table-kind="summary" size="small" sx={{minWidth:850}}><TableHead><TableRow>{columns.map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{result.rows.map(row=><TableRow key={row.id} hover data-cancelled={row.status==='CANCELLED'}><TableCell><Button size="small" onClick={()=>go(type,row.id)}>{row.number}</Button></TableCell>{type==='jobs'?<>{cell(row.data.customer?.name)}{cell(row.houseNumber||t[row.houseStatus])}{cell(row.masterId?row.masterNumber:t.noMaster)}{cell(t[row.mode]+(row.service==='EXPRESS'?' · '+t.EXPRESS:''))}{cell(row.data.origin)}{cell(row.data.destination)}<TableCell><Chip size="small" label={t[row.status]}/></TableCell></>:<>{cell(row.data.origin)}{cell(row.data.destination)}{cell(row.data.etd)}{cell(row.data.eta)}</>}</TableRow>)}{!result.rows.length&&<TableStatusRow colSpan={columns.length} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={()=>setReload(n=>n+1)}/>}</TableBody></Table></PageResultTable><TablePagination component="div" count={result.total} page={offset/50} rowsPerPage={50} rowsPerPageOptions={[50]} onPageChange={(_,page)=>setOffset(page*50)} labelRowsPerPage="" getItemAriaLabel={kind=>kind==='previous'?t.previous:t.more}/></Paper></>:!detail?error?<Button onClick={()=>{setError('');setReload(n=>n+1);}}>{t.refresh}</Button>:<CircularProgress size={24}/>:<>
 <FreightWizard key={type+':'+id} embedded orgId={orgId} type={type} initial={detail} t={t} api={api} onDirtyChange={setDetailDirty} onBusyChange={setSavingDetail} onClose={()=>go(type)} onSaved={row=>{setDetail(row);setReload(n=>n+1);}}/>
 {type==='masters'?<Paper variant="outlined" sx={{p:2}}><Typography variant="subtitle1">{t.children} · {detail.jobs.length}</Typography><TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[t.number,t.customer,t.houseNumber,t.quantity,t.weightKg,t.cbm].map((label,index)=><TableCell key={label} align={index>=3?'right':undefined}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{detail.jobs.map(job=><TableRow key={job.id} data-cancelled={job.status==='CANCELLED'}><TableCell><Button onClick={()=>go('jobs',job.id)}>{job.number}</Button></TableCell>{cell(job.data.customer?.name)}{cell(job.houseNumber||t[job.houseStatus])}{cell(formatNumericValue(job.data.quantity)+' '+job.data.unit,true)}{cell(job.data.weightKg,true)}{cell(job.data.cbm,true)}</TableRow>)}{!detail.jobs.length&&<TableStatusRow colSpan={6} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer></Paper>:<>
 <Paper variant="outlined" sx={{p:2}}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="subtitle1">{t.packages}</Typography>{type==='jobs'&&<Button disabled={busy||savingDetail} onClick={()=>startPackage()}>{t.addPackage}</Button>}</Stack><TableContainer><Table data-table-kind="summary" size="small" sx={{minWidth:600}}><TableHead><TableRow>{[t.label,t.quantity,t.weightKg,t.cbm,type==='jobs'?t.dispatch:t.number].map((label,index)=><TableCell key={label} align={index>=1&&index<=3?'right':undefined}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{detail.packages.map(p=><TableRow key={p.id}><TableCell>{type==='jobs'?<Button disabled={busy||savingDetail} onClick={()=>startPackage(p)}>{p.label}</Button>:p.label}</TableCell>{cell(p.quantity,true)}{cell(p.weightKg,true)}{cell(p.cbm,true)}<TableCell>{type==='jobs'?(p.dispatchId?<Button onClick={()=>go('dispatches',p.dispatchId)}><DispatchNumber api={api} id={p.dispatchId}/></Button>:t.unassigned):<Button onClick={()=>go('jobs',p.jobId)}>{p.jobNumber}</Button>}</TableCell></TableRow>)}{!detail.packages.length&&<TableStatusRow colSpan={5} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer></Paper>
 <Paper variant="outlined" sx={{p:2}}><Typography variant="subtitle1">{t.documents}</Typography><Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>{(type==='dispatches'?['MANIFEST']:['AN','DO','POD','MANIFEST',...(detail.houseStatus==='HOUSE'?['HOUSE_DRAFT']:[])]).map(kind=><Button key={kind} disabled={busy} onClick={()=>createDocument(kind)}>{t[kind]} · {t.createDocument}</Button>)}</Stack>{detail.documents.map(doc=><Stack key={doc.id} direction="row" spacing={1} alignItems="center" sx={{mt:1}}><Button disabled={busy||savingDetail} onClick={()=>openDocument(doc)}>{doc.number}</Button>{type==='jobs'&&<Button disabled={busy||savingDetail} onClick={()=>mutate(async()=>{await requestJSON('/shipping-requests/'+id+'/documents/share'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({documentId:doc.id})});showNotification(t.saved,'success');})}>{(shippingText[languageCode]||shippingText.en).shareDocument}</Button>}<Typography variant="caption">{dateText(doc.createdAt)} · {t.version} {doc.sourceVersion}</Typography></Stack>)}</Paper></>}
 <Paper variant="outlined" sx={{p:2}}><Typography variant="subtitle1">{t.history}</Typography>{detail.history.map(row=><Typography key={row.version} variant="body2" sx={{mt:1}}>{t.version} {row.version} · {row.actor} · {dateText(row.createdAt)}</Typography>)}</Paper></>}
 {editing&&<FreightWizard orgId={orgId} type={type} initial={editing} t={t} api={api} onClose={()=>setEditing(null)} onSaved={row=>{setEditing(null);go(type,row.id);setReload(n=>n+1);}}/>}
 <Dialog open={!!packageEdit} onClose={()=>{if(!busy)setPackageEdit(null);}} fullWidth maxWidth="sm"><DialogTitle>{t.packages}</DialogTitle><DialogContent><Stack spacing={2}>{error&&<Alert severity="error">{error}</Alert>}{packageEdit&&<>{['label','quantity','weightKg','cbm'].map(field=>field==='cbm'?<VolumeInput key={field} label={t.cbm} value={packageEdit.cbm} formula={packageEdit.cbmFormula} quantity={packageEdit.quantity} languageCode={languageCode} disabled={busy} onChange={patch=>setPackageEdit(old=>({...old,...patch}))}/>:<NumericTextField disabled={busy} numeric={field!=='label'} key={field} label={t[field]} value={packageEdit[field]} type={field==='label'?'text':'number'} inputProps={{'data-text-case':field==='label'?'preserve':undefined,min:field==='quantity'?1:0,step:field==='quantity'?1:'any'}} onChange={e=>setPackageEdit({...packageEdit,[field]:e.target.value})}/>)}<Autocomplete disabled={busy} options={packageRows} onInputChange={(_,value,reason)=>{if(reason==='input')setPackageSearch(value);}} getOptionLabel={row=>row.number} value={packageRows.find(r=>r.id===packageEdit.dispatchId)||null} onChange={(_,row)=>setPackageEdit({...packageEdit,dispatchId:row?.id||null})} renderInput={p=><TextField {...p} label={t.dispatch}/>}/></>}</Stack></DialogContent><DialogActions><Button disabled={busy} onClick={()=>mutate(async()=>{await api('jobs/'+id+'/packages',{method:'POST',body:JSON.stringify(packageEdit)});if(alive.current)setPackageEdit(null);})}>{t.save}</Button></DialogActions></Dialog>
 <Dialog open={!!document} onClose={()=>setDocument(null)} fullWidth maxWidth="lg"><DialogTitle>{document?.number} · {t.draft}</DialogTitle><DialogContent sx={{p:0}}>{document&&<Box component="iframe" title={t.documents} srcDoc={freightDocumentHtml(document,t)} sandbox="" sx={{width:'100%',height:'65vh',border:0}}/>}</DialogContent><DialogActions><Button onClick={()=>setDocument(null)}>{t.close}</Button><Button onClick={()=>{if(!printFreightDocument(document,t))setError(t.error);}}>{t.print}</Button></DialogActions></Dialog>
 </PageContentStack></AppPageContainer>;
}
function DispatchNumber({api,id}){const [number,setNumber]=useState('…');useEffect(()=>{let live=true;api('dispatches/'+id).then(row=>{if(live)setNumber(row.number);}).catch(()=>{if(live)setNumber('—');});return()=>{live=false;};},[api,id]);return number;}
function FreightFormShell({embedded,children,...props}){return embedded?<Paper variant="outlined">{children}</Paper>:<Dialog {...props}>{children}</Dialog>;}
function FreightWizard({type,initial,t,api,onClose,onSaved,embedded=false,onDirtyChange,onBusyChange}){
 const {languageCode}=useLanguage(),{showNotification}=useAppActions();

 const dialogs=usePageDialogs();
 const [baseline,setBaseline]=useState(initial);
 const [form,setForm]=useState(initial),[step,setStep]=useState(0),[customers,setCustomers]=useState([]),[masters,setMasters]=useState([]),[masterSearch,setMasterSearch]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(type!=='jobs')return;let live=true;api('options').then(rows=>{if(live)setCustomers(rows);}).catch(e=>{if(live)setError(explainUserNotice(e, freightError(e,t)));});return()=>{live=false;};},[api,t,type]);
 useEffect(()=>{if(type==='masters')return;let live=true;const timer=setTimeout(()=>api('masters',{query:{search:masterSearch}}).then(rows=>{if(live)setMasters(rows.rows);}).catch(e=>{if(live)setError(explainUserNotice(e, freightError(e,t)));}),200);return()=>{live=false;clearTimeout(timer);};},[api,masterSearch,t,type]);
 const dirty=JSON.stringify(form)!==JSON.stringify(baseline);useUnsavedChanges(dirty);
 useEffect(()=>{onDirtyChange?.(dirty);},[dirty,onDirtyChange]);
 useEffect(()=>{onBusyChange?.(busy);return()=>onBusyChange?.(false);},[busy,onBusyChange]);
 useEffect(()=>()=>onDirtyChange?.(false),[onDirtyChange]);
 useEffect(()=>{if(embedded&&!busy&&!dirty&&initial.version>baseline.version){setForm(initial);setBaseline(initial);}},[initial,embedded,busy,dirty,baseline.version]);
 const close=async()=>{if(!busy&&(!dirty||await dialogs.confirm('',{purpose:'discard'})))onClose();};
 const update=(field,value,data=false)=>!lock.current&&setForm(old=>data?{...old,data:{...old.data,[field]:value}}:{...old,[field]:value,...(field==='mode'?{masterId:null}:{})});
 const text=(field,data=true,extra={})=>field==='cbm'?<VolumeInput key={field} label={t.cbm} value={form.data.cbm} formula={form.data.cbmFormula} quantity={form.data.quantity} languageCode={languageCode} disabled={busy} onChange={patch=>setForm(old=>({...old,data:{...old.data,...patch}}))}/>:<NumericTextField disabled={busy} numeric={extra.type==='number'} key={field} name={field} id={'freight-'+field} fullWidth size="small" label={t[field]} value={(data?form.data[field]:form[field])??''} onChange={e=>update(field,e.target.value,data)} {...extra}/>;
 const select=(field,values,data=false)=><TextField disabled={busy} key={field} id={'freight-'+field} fullWidth select size="small" label={t[field]} value={(data?form.data[field]:form[field])??values[0]} onChange={e=>update(field,e.target.value,data)}>{values.map(value=><MenuItem key={value} value={value}>{t[value]}</MenuItem>)}</TextField>;
 const missingRequired=type==='jobs'
  ? !form.customerId||(form.houseStatus==='HOUSE'&&!form.houseNumber?.trim())
  : type==='masters'&&!form.number?.trim();
 const next=()=>{
  if(step===0&&missingRequired){setError(t.required);return;}
  setError('');setStep(n=>n+1);
 };
 const save=async()=>{
  if(missingRequired){setError(t.required);return;}
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const row=await api(type+(initial.id?'/'+initial.id:''),{
    method:initial.id?'PUT':'POST',body:JSON.stringify(form)
   });
   if(!alive.current)return;
   if(row.approvalPending){
    // A submitted proposal has no saved job until its final approval.
    showNotification((changeApprovalText[languageCode]||changeApprovalText.en).submitted,'success');
    if(embedded){setForm(initial);setBaseline(initial);}else onClose();
    return;
   }
   setForm(row);setBaseline(row);onSaved(row);
  }catch(e){
   if(alive.current)setError(explainUserNotice(e,freightError(e,t),languageCode));
  }finally{
   lock.current=false;if(alive.current)setBusy(false);
  }
 };
 const masterOptions=masters.filter(row=>type==='dispatches'||row.mode===form.mode),currentMaster=masterOptions.find(row=>row.id===form.masterId)||(form.masterId&&initial.master?.id===form.masterId?initial.master:null);
 const basicFields=<Box sx={grid}>
 {type==='jobs'?<><Autocomplete disabled={busy} options={customers} getOptionLabel={row=>row.name} value={customers.find(row=>row.id===form.customerId)||null} onChange={(_,row)=>update('customerId',row?.id||null)} renderInput={p=><TextField {...p} required size="small" label={t.customer}/>}/>{select('service',['GENERAL','EXPRESS'])}{select('mode',['SEA','AIR','ROAD'])}{select('direction',['IMPORT','EXPORT','OTHER'],true)}{select('houseStatus',['UNKNOWN','NONE','HOUSE'])}{form.houseStatus==='HOUSE'&&text('houseNumber',false,{required:true})}</>:type==='masters'?<>{text('number',false,{required:true})}{select('mode',['SEA','AIR','ROAD'])}{text('carrier')}{text('issuer')}</>:null}
 {type!=='masters'&&<Autocomplete disabled={busy} options={masterOptions} getOptionLabel={row=>row.number} value={currentMaster} isOptionEqualToValue={(a,b)=>a.id===b.id} onInputChange={(_,value,reason)=>{if(reason==='input')setMasterSearch(value);}} onChange={(_,row)=>setForm(old=>({...old,masterId:row?.id||null,data:{...old.data,...Object.fromEntries(['origin','destination','etd','eta','vessel','voyage'].filter(field=>!old.data[field]&&row?.data[field]).map(field=>[field,row.data[field]]))}}))} renderInput={p=><TextField {...p} label={t.master} size="small"/>}/>}</Box>;
 const transportFields=<Stack spacing={2}><Box sx={grid}>{['origin','destination','etd','eta','vessel','voyage'].map(field=>text(field,true,{...(field==='etd'||field==='eta'?{type:'date',InputLabelProps:{shrink:true}}:{})}))}{type==='jobs'&&<>{['shipper','consignee','notify','billTo','cargo','marks'].map(field=>text(field,true,{multiline:true,minRows:2}))}{['quantity','unit','weightKg','cbm','freightTerms'].map(field=>text(field,true,['quantity','weightKg','cbm'].includes(field)?{type:'number',inputProps:{min:0,step:field==='quantity'?1:'any'}}:{}))}{select('status',statuses)}{form.status==='DELIVERED'&&<>{text('deliveryDate',true,{type:'date',InputLabelProps:{shrink:true}})}{text('recipient')}</>}</>}</Box>{text('remark',true,{multiline:true,minRows:2})}</Stack>;
 return <FreightFormShell embedded={embedded} open onClose={close} fullWidth maxWidth="md"><DialogTitle>{t[type]} · {initial.id?t.edit:t.new}</DialogTitle><DialogContent dividers>{!embedded&&<Stepper activeStep={step} alternativeLabel sx={{mb:3}}>{[t.basic,t.transport,t.review].map(label=><Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}{error&&<Alert severity="error" sx={{mb:2}}>{error}</Alert>}{embedded?<Stack spacing={2}>{basicFields}{transportFields}</Stack>:step===0?basicFields:step===1?transportFields:<Stack spacing={2}><Typography>{t.summary}</Typography><Paper variant="outlined" sx={{p:2}}>{[[t.customer,customers.find(r=>r.id===form.customerId)?.name],[t.number,form.number],[t.mode,t[form.mode]],[t.houseNumber,form.houseStatus==='HOUSE'?form.houseNumber:t[form.houseStatus]],[t.master,currentMaster?.number],[t.origin,form.data.origin],[t.destination,form.data.destination],[t.quantity,form.data.quantity],[t.weightKg,form.data.weightKg],[t.cbm,form.data.cbm]].filter(([,value])=>value).map(([label,value])=><Typography key={label} sx={{mb:1}}>{label}: {value}</Typography>)}</Paper></Stack>}</DialogContent><DialogActions>{!embedded&&step>0&&<Button disabled={busy} onClick={()=>setStep(n=>n-1)}>{t.back}</Button>}<SaveButton loading={busy} disabled={busy||embedded&&!dirty} onClick={embedded||step===2?save:next}>{embedded||step===2?t.save:t.next}</SaveButton></DialogActions></FreightFormShell>;
}
