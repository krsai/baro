import React,{useEffect,useRef,useState} from 'react';
import {useParams} from 'react-router-dom';
import {Button,Chip,DialogActions,DialogContent,DialogTitle,LinearProgress,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Dialog from '../../components/AppDialog';
import Alert from '../../components/AppNotice';
import AppPageContainer from '../../components/AppPageContainer';
import LocalizedDateField from '../../components/LocalizedDateField';
import SaveButton from '../../components/SaveButton';
import TableStatusRow from '../../components/TableStatusRow';
import OrderShipmentGrid,{shipmentCellKey,shipmentLabel,shipmentNumber} from '../../components/OrderShipmentGrid';
import OrderShipmentSummary,{ShipmentTotals} from '../../components/OrderShipmentSummary';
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
export default function OrderShipments(){const {activeOrgId}=useAuth(),{orderId}=useParams();return <ShipmentWorkspace key={activeOrgId+':'+orderId} orgId={activeOrgId} orderId={orderId}/>;}
function ShipmentWorkspace({orgId,orderId}){
 const {languageCode}=useLanguage(),{navigateToPath,showNotification}=useAppActions(),{active:isActive}=useRequestScopeContext();
 const t=orderShipmentText[languageCode]||orderShipmentText.en;
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const [values,setValues]=useState({}),[date,setDate]=useState(today),[remark,setRemark]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[dialog,setDialog]=useState(null);
 const [summaryOpen,setSummaryOpen]=useState(false);
 const baselineDate=useRef(date);
 const lock=useRef(false),pending=useRef(null),live=useRef(true);
 const dirty=Object.values(values).some(value=>value!=='')||remark!==''||date!==baselineDate.current;
 useUnsavedChanges(dirty||uncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;const controller=new AbortController();setLoading(true);setError('');requestJSON('/orders/'+orderId+'/shipments'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(result=>{if(active)setData(result);}).catch(e=>{if(active&&e.name!=='AbortError'){setData(null);setError(t.failed);}}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;controller.abort();};},[orgId,orderId,reload]);
 useWorkspaceRefreshOnEvent({orgId,topics:['orders','order-shipments'],isActive,isBlocked:dirty||busy||uncertain||!!dialog,onRefresh:()=>setReload(n=>n+1)});
 const edit=action=>{if(!busy&&!uncertain){pending.current=null;action();}};
 const changed=()=>{setReload(n=>n+1);emitWorkspaceDataChanged({orgId,source:'order-shipments',topics:['orders','order-shipments']});showNotification(t.saved,'success');};
 const failure=e=>{const unknown=!e.status||e.status>=500;setUncertain(unknown);setError(unknown?t.uncertain:String(e.message).includes('SHIPPING_CHANGED')?t.changed:t.failed);return unknown;};
 const submit=async()=>{
  if(lock.current||!data)return;
  const entered=data.cells.filter(cell=>values[shipmentCellKey(cell)]!==undefined&&values[shipmentCellKey(cell)]!=='');
  if(!date||entered.some(cell=>!/^\d+$/.test(values[shipmentCellKey(cell)])||!Number.isSafeInteger(Number(values[shipmentCellKey(cell)]))||Number(values[shipmentCellKey(cell)])>2147483647)){showNotification(t.invalid,'warning');return;}
  const lines=entered.map(cell=>({itemId:cell.itemId,size:cell.size,quantity:Number(values[shipmentCellKey(cell)])})).filter(line=>line.quantity>0);
  if(!lines.length){showNotification(t.invalid,'warning');return;}
  pending.current=pending.current||{clientKey:crypto.randomUUID(),shipmentDate:date,remark,lines};lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/orders/'+orderId+'/shipments'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});if(live.current){pending.current=null;baselineDate.current=date;setValues({});setRemark('');setUncertain(false);changed();}}
  catch(e){if(live.current&&!failure(e))pending.current=null;}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const cancel=async()=>{
  if(lock.current||!dialog?.reason.trim())return;lock.current=true;setBusy(true);setError('');
  try{await requestJSON('/orders/'+orderId+'/shipments/'+dialog.shipment.id+'/cancel'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({version:dialog.shipment.version,reason:dialog.reason})});if(live.current){setDialog(null);setUncertain(false);changed();}}
  catch(e){if(live.current)failure(e);}finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const locked=loading||busy||uncertain;
 const over=data?.cells.some(cell=>Number(values[shipmentCellKey(cell)]||0)>cell.remaining);
 return <AppPageContainer title={data?data.order.orderNumber+' / '+t.title:t.title} titleActions={<Stack direction="row" spacing={1}><Button disabled={loading||!data||busy||uncertain||!!dialog} onClick={()=>setSummaryOpen(true)}>{t.summary}</Button><Button disabled={busy||uncertain} onClick={()=>navigateToPath('/order')}>{t.back}</Button><SaveButton onClick={submit} disabled={loading||!data?.cells?.length||!Object.values(values).some(value=>Number(value)>0)||!!dialog} loading={busy}>{uncertain?t.retry:t.register}</SaveButton></Stack>}>
  <Stack spacing={2}>{loading&&<LinearProgress/>}{error&&<Alert severity="error" action={!busy&&!uncertain&&<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{error}</Alert>}
   {data&&<><Stack direction="row" spacing={2}><Typography variant="h6">{data.order.orderNumber}</Typography><Typography>{shipmentLabel(data.order.customerOrg,languageCode)}</Typography></Stack><ShipmentTotals data={data} text={t}/>
    <Paper variant="outlined" sx={{overflow:'hidden'}}><Stack direction={{xs:'column',sm:'row'}} spacing={2} sx={{p:2}}><LocalizedDateField label={t.date} value={date} disabled={locked} onChange={event=>edit(()=>setDate(event.target.value))}/><TextField label={t.remark} value={remark} disabled={locked} onChange={event=>edit(()=>setRemark(event.target.value))} inputProps={{maxLength:2000}} sx={{flex:1}}/><Typography>{t.current}: {shipmentNumber(Object.values(values).reduce((sum,value)=>sum+(Number(value)||0),0))}</Typography></Stack>
     {over&&<Alert severity="warning">{t.overWarning}</Alert>}
     {data.cells.length?<OrderShipmentGrid data={data} text={t} languageCode={languageCode} values={values} disabled={locked} onChange={(key,value)=>edit(()=>setValues(old=>({...old,[key]:value})))}/>:<Alert severity="info">{t.noCells}</Alert>}
    </Paper>
    <Paper variant="outlined"><Typography variant="h6" sx={{p:2}}>{t.history}</Typography><TableContainer><Table size="small" data-table-kind="records"><TableHead><TableRow>{[t.status,t.date,t.current,t.total,t.remark,t.by,t.cancelShipment].map((label,i)=><TableCell key={i}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{data.shipments.map(shipment=><TableRow key={shipment.id}><TableCell><Chip size="small" label={shipment.cancelledAt?t.cancelled:t.active}/></TableCell><TableCell>{shipment.shipmentDate}</TableCell><TableCell>{shipment.lines.map((cell,i)=><Typography key={i} variant="body2">{cell.style?.code} · {shipmentLabel(cell.color,languageCode)} · {t[cell.gender]||cell.gender} · {cell.size}: {shipmentNumber(cell.quantity)}</Typography>)}</TableCell><TableCell align="right">{shipmentNumber(shipment.lines.reduce((sum,cell)=>sum+cell.quantity,0))}</TableCell><TableCell>{shipment.remark}{shipment.cancelledAt&&<Typography>{shipment.cancellationReason}</Typography>}</TableCell><TableCell>{shipment.createdByName}</TableCell><TableCell>{!shipment.cancelledAt&&<Button color="error" disabled={locked||dirty} onClick={()=>setDialog({shipment,reason:''})}>{t.cancelShipment}</Button>}</TableCell></TableRow>)}{!data.shipments.length&&<TableStatusRow colSpan={7} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer></Paper>
   </>}
  </Stack>
  <Dialog open={summaryOpen} onClose={()=>setSummaryOpen(false)} fullWidth maxWidth="xl"><DialogTitle>{t.summary}</DialogTitle><DialogContent>{summaryOpen&&<OrderShipmentSummary orgId={orgId} orderId={orderId} onRegister={()=>setSummaryOpen(false)}/>}</DialogContent><DialogActions><Button onClick={()=>setSummaryOpen(false)}>{t.cancel}</Button></DialogActions></Dialog>
  <Dialog open={!!dialog} onClose={()=>{if(!busy&&!uncertain)setDialog(null);}} fullWidth maxWidth="sm"><DialogTitle>{t.cancelTitle}</DialogTitle><DialogContent>{error&&<Alert severity="error">{error}</Alert>}<TextField fullWidth autoFocus required label={t.reason} value={dialog?.reason||''} disabled={busy||uncertain} onChange={event=>setDialog(old=>({...old,reason:event.target.value}))} inputProps={{maxLength:1000}}/></DialogContent><DialogActions><SaveButton onClick={cancel} loading={busy} disabled={!dialog?.reason.trim()}>{uncertain?t.retry:t.confirm}</SaveButton></DialogActions></Dialog>
 </AppPageContainer>;
}
