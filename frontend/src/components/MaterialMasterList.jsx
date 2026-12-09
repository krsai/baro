import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import Dialog from './AppDialog';
import RecordDetails from './RecordDetails';
import {RecordInteractionScope,RecordRow} from './RecordInteraction';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import TableStatusRow from './TableStatusRow';
import {materialMasterText,materialInputLabels} from '../constants/materialMaster';
import MaterialVariantRows from './MaterialVariantRows';
import MaterialVariantEditor from './MaterialVariantEditor';
import {materialVariantManagementText,variantManagementError} from '../constants/materialVariantManagement';
import {usePageDialogs} from './PageDialogProvider';
import {useAppActions} from '../context/AppContext';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import AddIcon from '@mui/icons-material/Add';
import useWorkspaceRefreshOnEvent from '../hooks/useWorkspaceRefreshOnEvent';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,DialogTitle,LinearProgress,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import AppNotice from './AppNotice';
import {useAuth} from '../context/AuthContext';
import {useLanguage} from '../context/LanguageContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {materialItemText,materialItemName} from '../constants/materialItems';
export default function MaterialMasterList({keyword=''}){
 const {activeOrgId:orgId}=useAuth(),{languageCode}=useLanguage(),t=materialItemText[languageCode]||materialItemText.en;
 const [catalogue,setCatalogue]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[variants,setVariants]=useState([]);
 const [registerOpen,setRegisterOpen]=useState(false),[editor,setEditor]=useState(null),[deleting,setDeleting]=useState(false),[variantError,setVariantError]=useState('');
 const [selectedBaseId,setSelectedBaseId]=useState(null),masterText=materialMasterText[languageCode]||materialMasterText.en;
 const deletion=useRef(null),dialogs=usePageDialogs(),{showNotification}=useAppActions(),m=materialVariantManagementText[languageCode]||materialVariantManagementText.en;
 const sequence=useRef(0),scope=useRef(orgId);scope.current=orgId;
 const load=useCallback(async()=>{const token=++sequence.current;setLoading(true);setError('');try{const [options,stockItems]=await Promise.all([requestJSON('/material-items/catalogue'+buildQueryString({orgId}),{skipCache:true}),requestJSON('/material-items/variants'+buildQueryString({orgId}),{skipCache:true})]);if(token!==sequence.current)return;setCatalogue(options);setVariants(stockItems);}catch{if(token===sequence.current)setError(t.failed);return false;}finally{if(token===sequence.current)setLoading(false);}},[orgId,t.failed]);
 useEffect(()=>{scope.current=orgId;setSelectedBaseId(null);setRegisterOpen(false);setEditor(null);setCatalogue(null);setVariants([]);load();return()=>{sequence.current++;scope.current=null;};},[load]);
 useWorkspaceRefreshOnEvent({orgId,topics:['inventory-movements','inventory-stock','accounting-codes'],isBlocked:selectedBaseId!==null||registerOpen||Boolean(editor)||deleting||Boolean(deletion.current),onRefresh:load});
 const search=keyword.trim().toLocaleLowerCase();
 const rows=variants.map(row=>{const code=catalogue?.codes.find(code=>code.baseId===row.baseId);return {...row,base:code?.base||row.baseSnapshot||{},editable:Boolean(code)};});
 const masters=(catalogue?.codes||[]).filter(code=>[code.base.code,materialItemName(code.base,languageCode),materialInputLabels(code.base,languageCode,'REQUIRED')].join(' ').toLocaleLowerCase().includes(search));
 const selected=catalogue?.codes.find(code=>code.baseId===selectedBaseId);
 const closeDetail=()=>{if(!deleting&&!deletion.current&&!registerOpen&&!editor)setSelectedBaseId(null);};
 const changed=()=>emitWorkspaceDataChanged({orgId,topics:['inventory-movements','inventory-stock']});
 const remove=async row=>{if(deleting)return;if(!deletion.current&&!await dialogs.confirm(m.confirm,{title:m.remove}))return;deletion.current??=row;setDeleting(true);setVariantError('');try{await requestJSON('/material-items/variants/'+row.id+buildQueryString({orgId}),{method:'DELETE',body:JSON.stringify({revision:row.revision})});if(scope.current!==orgId)return;deletion.current=null;showNotification(m.deleted,'success');changed();await load();}catch(e){if(scope.current!==orgId)return;if(isDefinitiveRequestError(e))deletion.current=null;setVariantError(variantManagementError(e,m));}finally{if(scope.current===orgId)setDeleting(false);}};
 const registrationAction=<Button variant="contained" startIcon={<AddIcon/>} disabled={loading||!selected||Boolean(error)} onClick={()=>setRegisterOpen(true)}>{m.add}</Button>;
 return <Stack spacing={2}>
 {error&&<AppNotice severity="error" action={<Button onClick={load} disabled={loading}>{t.retry}</Button>}>{error}</AppNotice>}
 {variantError&&<AppNotice severity="error" action={deletion.current?<Button onClick={()=>remove(deletion.current)} disabled={deleting}>{t.retry}</Button>:undefined}>{variantError}</AppNotice>}
 <Typography variant="body2" color="text.secondary">{masterText.shared}</Typography>
 {loading&&<LinearProgress/>}
 {!loading&&!error&&<TableContainer component={Paper} variant="outlined"><Table data-table-kind="summary" size="small" aria-label={masterText.title}><TableHead><TableRow>{[t.code,t.name,masterText.required,masterText.optional,t.unit].map(label=><TableCell key={label}>{label}</TableCell>)}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead><TableBody><RecordInteractionScope as={React.Fragment}>{masters.map(code=><RecordRow key={code.baseId} recordKey={code.baseId} openPresentation="modal" onOpen={()=>setSelectedBaseId(code.baseId)}><TableCell>{code.base.code}</TableCell><TableCell>{materialItemName(code.base,languageCode)}</TableCell><TableCell>{materialInputLabels(code.base,languageCode,'REQUIRED')}</TableCell><TableCell>{materialInputLabels(code.base,languageCode,'OPTIONAL')}</TableCell><TableCell>{materialItemName(catalogue.units.find(unit=>unit.id===code.base.materialUnitId),languageCode)||'—'}</TableCell><TableActionsCell languageCode={languageCode}/></RecordRow>)}</RecordInteractionScope>{!masters.length&&<TableStatusRow colSpan={6} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer>}
 {selected&&<Dialog open onClose={closeDetail} fullWidth maxWidth="lg"><DialogTitle>{masterText.title} · {selected.base.code} / {materialItemName(selected.base,languageCode)}</DialogTitle><DialogContent><Stack spacing={2}><RecordDetails framed={false} fields={[{key:'required',label:masterText.required,value:materialInputLabels(selected.base,languageCode,'REQUIRED')},{key:'optional',label:masterText.optional,value:materialInputLabels(selected.base,languageCode,'OPTIONAL')}]}/><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="subtitle2">{masterText.items}</Typography>{registrationAction}</Stack><MaterialVariantRows rows={rows.filter(row=>row.baseId===selectedBaseId)} languageCode={languageCode} onEdit={row=>setEditor(row)} onDelete={remove} disabled={deleting||Boolean(deletion.current)}/></Stack></DialogContent><DialogActions><Button disabled={deleting||Boolean(deletion.current)||registerOpen||Boolean(editor)} onClick={closeDetail}>{t.close}</Button></DialogActions></Dialog>}
 {registerOpen&&selected&&<MaterialVariantEditor orgId={orgId} baseId={selectedBaseId} languageCode={languageCode} onClose={()=>setRegisterOpen(false)} onSaved={()=>{setRegisterOpen(false);showNotification(m.saved,'success');changed();load();}}/>}
 {editor&&<MaterialVariantEditor orgId={orgId} baseId={editor.baseId} row={editor} languageCode={languageCode} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);showNotification(m.saved,'success');changed();load();}}/>}
 </Stack>;
}
