import {materialConversionText} from '../constants/materialConversion';
import {unitCategoryLabel,unitCategoryFieldLabel,materialUnitCategories} from '../constants/unitCategories';
import {explainUserNotice} from '../utils/userNotice';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Button,LinearProgress,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import {RecordInteractionScope,RecordRow} from './RecordInteraction';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import TableStatusRow from './TableStatusRow';
import MaterialItemDialog from './MaterialItemDialog';
import AppNotice from './AppNotice';
import {materialMasterText,materialInputLabels} from '../constants/materialMaster';
import {materialItemText,materialItemName} from '../constants/materialItems';
import {useAuth} from '../context/AuthContext';
import {useLanguage} from '../context/LanguageContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import useWorkspaceRefreshOnEvent from '../hooks/useWorkspaceRefreshOnEvent';

export default function MaterialMasterList({keyword='',actionContainer}){
 const {activeOrgId:orgId}=useAuth(),{languageCode}=useLanguage(),t=materialItemText[languageCode]||materialItemText.en,masterText=materialMasterText[languageCode]||materialMasterText.en;
 const [catalogue,setCatalogue]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[dialog,setDialog]=useState(null),sequence=useRef(0);
 const load=useCallback(async()=>{const token=++sequence.current;setLoading(true);setError('');try{const data=await requestJSON('/material-items/catalogue'+buildQueryString({orgId}),{skipCache:true});if(token!==sequence.current)return false;setCatalogue(data);return true;}catch (noticeFailure){if(token===sequence.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));return false;}finally{if(token===sequence.current)setLoading(false);}},[orgId,t.failed]);
 useEffect(()=>{setDialog(null);setCatalogue(null);load();return()=>{sequence.current++;};},[load]);
 const retryRefresh=useWorkspaceRefreshOnEvent({orgId,topics:['accounting-codes'],isBlocked:Boolean(dialog),onRefresh:load});
 const retry=async()=>{const result=await retryRefresh();return result==null?load():result;};
 const search=keyword.trim().toLocaleLowerCase(),masters=(catalogue?.codes||[]).filter(code=>[code.base.code,materialItemName(code.base,languageCode),materialInputLabels(code.base,languageCode,'REQUIRED')].join(' ').toLocaleLowerCase().includes(search));
 const registration=<Button variant="contained" startIcon={<AddIcon/>} disabled={loading||!masters.length||Boolean(error)} onClick={()=>setDialog({baseId:masters[0]?.baseId,startNew:true})}>{t.add}</Button>;
 return <Stack spacing={2}>
  {actionContainer===undefined?registration:actionContainer?createPortal(registration,actionContainer):null}
  {error&&<AppNotice severity="error" action={<Button onClick={retry} disabled={loading}>{t.retry}</Button>}>{error}</AppNotice>}{loading&&<LinearProgress/>}
  <TableContainer component={Paper} variant="outlined"><Table data-table-kind="records" size="small" aria-label={masterText.title} sx={{minWidth:760}}><TableHead><TableRow>{[t.code,t.name,masterText.required,masterText.optional,(materialConversionText[languageCode]||materialConversionText.en).representative,unitCategoryFieldLabel(languageCode)].map(label=><TableCell key={label}>{label}</TableCell>)}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead>
   <RecordInteractionScope>{masters.map(code=><RecordRow key={code.baseId} recordKey={code.baseId} disabled={loading} openPresentation="modal" onOpen={()=>setDialog({baseId:code.baseId})}><TableCell>{code.base.code}</TableCell><TableCell>{materialItemName(code.base,languageCode)}</TableCell><TableCell>{materialInputLabels(code.base,languageCode,'REQUIRED')}</TableCell><TableCell>{materialInputLabels(code.base,languageCode,'OPTIONAL')}</TableCell><TableCell>{materialItemName(catalogue.units.find(unit=>unit.id===code.base.materialSettings?.representativeUnitId),languageCode)||'\u2014'}</TableCell><TableCell>{materialUnitCategories(code.base,catalogue.units).map(category=>unitCategoryLabel(category,languageCode)).join(', ')||'—'}</TableCell><TableActionsCell languageCode={languageCode}/></RecordRow>)}{!masters.length&&<TableStatusRow colSpan={7} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={retry}/>}</RecordInteractionScope>
  </Table></TableContainer>
  {dialog&&<MaterialItemDialog orgId={orgId} codes={catalogue.codes} baseId={dialog.baseId} startNew={dialog.startNew} languageCode={languageCode} onClose={()=>setDialog(null)}/>}
 </Stack>;
}
