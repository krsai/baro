import {shipmentControlsText} from '../../constants/shipmentControls';
import {orderFinalSettlementText} from '../../constants/orderFinalSettlement';
import {shipmentInputWarning} from '../../utils/warningDetails.mjs';
import {explainUserNotice} from '../../utils/userNotice';
import {isDefinitiveRequestError} from '../../utils/requestFailure.mjs';
import {TableActionsCell} from '../../components/TableActions';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useLocation,useParams} from 'react-router-dom';
import {Checkbox,FormControlLabel,Accordion,AccordionDetails,AccordionSummary,Button,Chip,DialogActions,DialogContent,DialogTitle,LinearProgress,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Dialog from '../../components/AppDialog';
import Alert from '../../components/AppNotice';
import AppPageContainer from '../../components/AppPageContainer';
import LocalizedDateField from '../../components/LocalizedDateField';
import SaveButton from '../../components/SaveButton';
import TableStatusRow from '../../components/TableStatusRow';
import OrderShipmentGrid,{shipmentCellKey,shipmentLabel,shipmentNumber,shipmentStyleLabel} from '../../components/OrderShipmentGrid';
import OrderShipmentSummary from '../../components/OrderShipmentSummary';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import {orderShipmentText} from '../../constants/orderShipments';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
export default function OrderShipments(){const {activeOrgId}=useAuth(),{orderId}=useParams(),{pathname}=useLocation();return <ShipmentWorkspace key={activeOrgId+':'+orderId} orgId={activeOrgId} orderId={orderId} statusView={pathname.endsWith('/shipment-status')}/>;}
function ShipmentWorkspace({orgId,orderId,statusView}){
 const {languageCode}=useLanguage(),{navigateToPath,showNotification}=useAppActions(),{active:isActive}=useRequestScopeContext();
 const t=orderShipmentText[languageCode]||orderShipmentText.en,finalText=orderFinalSettlementText[languageCode]||orderFinalSettlementText.en;
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const [values,setValues]=useState({}),[date,setDate]=useState(today),[remark,setRemark]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[dialog,setDialog]=useState(null);
 const controls=shipmentControlsText[languageCode]||shipmentControlsText.en;
 const [isFinal,setIsFinal]=useState(false),[transportReference,setTransportReference]=useState(''),[finalEdit,setFinalEdit]=useState(null);
 const finalPending=useRef(null);
 const baselineDate=useRef(date);
 const lock=useRef(false),pending=useRef(null),live=useRef(true);
 const inputDirty=transportReference!==''||isFinal||Object.values(values).some(value=>value!=='')||remark!==''||date!==baselineDate.current;
 const dirty=!!finalEdit||inputDirty;
 useUnsavedChanges(dirty||uncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;const controller=new AbortController();setLoading(true);setError('');requestJSON('/orders/'+orderId+'/shipments'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(result=>{if(active)setData(result);}).catch(e=>{if(active&&e.name!=='AbortError'){setData(null);setError(explainUserNotice(e, t.failed, languageCode));}}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;controller.abort();};},[orgId,orderId,reload,statusView]);
 useWorkspaceRefreshOnEvent({orgId,topics:['orders','order-shipments'],isActive,isBlocked:dirty||busy||uncertain||!!dialog,onRefresh:()=>setReload(n=>n+1)});
 const edit=action=>{if(!busy&&!uncertain){pending.current=null;action();}};
 const changeQuantity=useCallback((key,value)=>{if(!busy&&!uncertain){pending.current=null;setValues(old=>({...old,[key]:value}));}},[busy,uncertain]);
 const changed=()=>{setReload(n=>n+1);emitWorkspaceDataChanged({orgId,source:'order-shipments',topics:['orders','order-shipments']});showNotification(t.saved,'success');};
 const failure=e=>{const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);setError(unknown?t.uncertain:String(e.message).includes('SHIPPING_ALREADY_FINAL')?finalText.alreadyFinal:String(e.message).includes('SHIPPING_FINAL_INVOICE_LINKED')?finalText.linked:String(e.message).includes('SHIPPING_MANAGEMENT_EXCLUDED')?t.excluded:String(e.message).includes('SHIPPING_CHANGED')?t.changed:t.failed);return unknown;};
 const submit=async()=>{
  if(lock.current||!data)return;
  if(data.policy?.excluded&&!pending.current){showNotification(t.excluded,'warning');return;}
  const entered=data.cells.filter(cell=>values[shipmentCellKey(cell)]!==undefined&&values[shipmentCellKey(cell)]!=='');
  const warning=shipmentInputWarning(date,entered.map(cell=>values[shipmentCellKey(cell)]),languageCode);if(warning){showNotification(warning,'warning');return;}
  const lines=entered.map(cell=>({itemId:cell.itemId,size:cell.size,gender:cell.gender,quantity:Number(values[shipmentCellKey(cell)])})).filter(line=>line.quantity>0);
  if(!lines.length)return;
  pending.current=pending.current||{clientKey:crypto.randomUUID(),shipmentDate:date,remark,lines,isFinal,transportReference};lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/orders/'+orderId+'/shipments'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});if(live.current){pending.current=null;baselineDate.current=date;setValues({});setRemark('');setTransportReference('');setIsFinal(false);setUncertain(false);changed();}}
  catch(e){if(live.current&&!failure(e))pending.current=null;}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const editFinal=(shipment,value)=>{if(busy||uncertain)return;finalPending.current=null;setFinalEdit(value===shipment.isFinal?null:{shipment,isFinal:value});};
 const saveFinal=async()=>{
  if(lock.current||!finalEdit)return;
  const attempt=finalPending.current||{shipmentId:finalEdit.shipment.id,body:{clientKey:crypto.randomUUID(),version:finalEdit.shipment.version,isFinal:finalEdit.isFinal}};
  finalPending.current=attempt;lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/orders/'+orderId+'/shipments/'+attempt.shipmentId+'/final'+buildQueryString({orgId}),{method:'PUT',body:JSON.stringify(attempt.body)});if(live.current){finalPending.current=null;setFinalEdit(null);setUncertain(false);changed();}}
  catch(e){if(live.current&&!failure(e))finalPending.current=null;}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const cancel=async()=>{
  if(lock.current||!dialog?.reason.trim())return;lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/orders/'+orderId+'/shipments/'+dialog.shipment.id+'/cancel'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({version:dialog.shipment.version,reason:dialog.reason})});if(live.current){setDialog(null);setUncertain(false);changed();}}
  catch(e){if(live.current)failure(e);}finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const locked=loading||busy||uncertain;
 const entryLocked=locked||Boolean(data?.policy?.excluded)||Boolean(data?.finalShipment);
 const over=data?.cells.some(cell=>Number(values[shipmentCellKey(cell)]||0)>cell.remaining);
 return <AppPageContainer title={data?data.order.orderNumber+' / '+(statusView?t.summary:t.title):(statusView?t.summary:t.title)} titleActions={<Stack direction="row" spacing={1}>{(!statusView||!data?.policy?.excluded)&&<Button variant={statusView?'contained':'outlined'} disabled={loading||!data||busy||uncertain||!!dialog} onClick={()=>navigateToPath('/order/'+orderId+(statusView?'/shipments':'/shipment-status'))}>{statusView?t.title:t.summary}</Button>}{!statusView&&(!data?.policy?.excluded||uncertain)&&<SaveButton onClick={finalEdit?saveFinal:submit} disabled={loading||(!uncertain&&data?.policy?.excluded)||(!finalEdit&&(!data?.cells?.length||Boolean(data?.finalShipment)||!Object.values(values).some(value=>Number(value)>0)))||!!dialog} loading={busy}>{uncertain?t.retry:t.register}</SaveButton>}</Stack>}>
  <Stack spacing={2}>{loading&&<LinearProgress/>}{error&&<Alert severity="error" action={!busy&&!uncertain&&<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{error}</Alert>}
   {data&&<>{data.finalShipment&&<Typography role="status" color="primary.main">{finalText.finalClosed}</Typography>}{data.policy?.excluded&&<Typography role="status" color="text.secondary">{t.excluded}</Typography>}<Stack direction="row" spacing={2}><Typography variant="h6">{data.order.orderNumber}</Typography><Typography>{shipmentLabel(data.order.customerOrg,languageCode)}</Typography></Stack>{statusView?<OrderShipmentSummary data={data} text={t} languageCode={languageCode}/>:null}
    {!statusView&&!data.policy?.excluded&&<Paper variant="outlined" sx={{overflow:'hidden',display:'flex',flexDirection:'column',gap:1.5,border:0,bgcolor:'transparent'}}><Stack direction="row" spacing={2} useFlexGap flexWrap="wrap" alignItems="center" sx={{pt:1.5,pb:1}}><LocalizedDateField label={t.date} value={data.finalShipment?.shipmentDate||date} disabled={entryLocked} onChange={event=>edit(()=>setDate(event.target.value))}/><TextField label={controls.reference} value={data.finalShipment?.transportReference??transportReference} disabled={entryLocked} onChange={event=>edit(()=>setTransportReference(event.target.value))} inputProps={{maxLength:200,'data-text-case':'preserve'}} sx={{width:{xs:'100%',sm:320},minWidth:0}}/><TextField label={controls.remark} value={data.finalShipment?.remark??remark} disabled={entryLocked} onChange={event=>edit(()=>setRemark(event.target.value))} inputProps={{maxLength:2000}} sx={{width:{xs:'100%',sm:220},minWidth:0}}/><FormControlLabel sx={{m:0}} control={<Checkbox checked={data.finalShipment?(finalEdit?.shipment.id===data.finalShipment.id?finalEdit.isFinal:true):isFinal} disabled={locked} onChange={event=>data.finalShipment?editFinal(data.finalShipment,event.target.checked):edit(()=>setIsFinal(event.target.checked))}/>} label={finalText.finalShipment}/></Stack>
     <Typography variant="body2" color="text.secondary" sx={{pb:.5}}>{t.entryHint}</Typography>
     {over&&<Alert severity="warning">{t.overWarning}</Alert>}
     {data.cells.length?<OrderShipmentGrid data={data} text={t} languageCode={languageCode} values={values} disabled={entryLocked} onChange={changeQuantity}/>:<Alert severity="info">{t.noCells}</Alert>}
    </Paper>}
    {statusView&&<Accordion disabled={!data.shipments.length}><AccordionSummary expandIcon={<ExpandMoreIcon/>}><Typography>{t.history} ({data.shipments.length})</Typography></AccordionSummary><AccordionDetails><Paper variant="outlined"><TableContainer><Table size="small" data-table-kind="records" data-table-layout="wide" sx={{minWidth:900}}><TableHead><TableRow>{[t.status,t.date,t.current,t.total,controls.reference,t.by,t.cancelShipment].map((label,i)=><TableCell key={i}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{data.shipments.map(shipment=><TableRow key={shipment.id}><TableCell><Chip size="small" label={shipment.cancelledAt?t.cancelled:shipment.isFinal?finalText.finalClosed:t.active}/>{!shipment.cancelledAt&&<><FormControlLabel sx={{m:0,display:'flex'}} control={<Checkbox size="small" checked={finalEdit?.shipment.id===shipment.id?finalEdit.isFinal:shipment.isFinal} disabled={busy||uncertain||inputDirty||!!finalEdit&&finalEdit.shipment.id!==shipment.id} onChange={event=>editFinal(shipment,event.target.checked)}/>} label={controls.final}/>{finalEdit?.shipment.id===shipment.id&&<Button size="small" disabled={busy} onClick={saveFinal}>{uncertain?t.retry:controls.saveFinal}</Button>}</>}</TableCell><TableCell>{shipment.shipmentDate}</TableCell><TableCell>{shipment.lines.map((cell,i)=><Typography key={i} variant="body2">{shipmentStyleLabel(cell.style)} · {shipmentLabel(cell.color,languageCode)} · {t[cell.gender]||cell.gender} · {cell.size}: {shipmentNumber(cell.quantity)}</Typography>)}</TableCell><TableCell align="right">{shipmentNumber(shipment.lines.reduce((sum,cell)=>sum+cell.quantity,0))}</TableCell><TableCell>{shipment.transportReference}<Typography variant="body2" color="text.secondary">{shipment.remark}</Typography>{shipment.cancelledAt&&<Typography>{shipment.cancellationReason}</Typography>}</TableCell><TableCell>{shipment.createdByName}</TableCell><TableActionsCell showOpen={false}>{!shipment.cancelledAt&&<Button color="error" disabled={locked||dirty} onClick={()=>setDialog({shipment,reason:''})}>{t.cancelShipment}</Button>}</TableActionsCell></TableRow>)}{!data.shipments.length&&<TableStatusRow colSpan={7} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer></Paper></AccordionDetails></Accordion>}
   </>}
  </Stack>
  <Dialog open={!!dialog} onClose={()=>{if(!busy&&!uncertain)setDialog(null);}} fullWidth maxWidth="sm"><DialogTitle>{t.cancelTitle}</DialogTitle><DialogContent>{error&&<Alert severity="error">{error}</Alert>}<TextField fullWidth required label={t.reason} value={dialog?.reason||''} disabled={busy||uncertain} onChange={event=>setDialog(old=>({...old,reason:event.target.value}))} inputProps={{maxLength:1000}}/></DialogContent><DialogActions><SaveButton onClick={cancel} loading={busy} disabled={!dialog?.reason.trim()}>{uncertain?t.retry:t.confirm}</SaveButton></DialogActions></Dialog>
 </AppPageContainer>;
}
