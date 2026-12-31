import {PageResultTable} from '../../components/ResultViewport';
import useSearchDelay from '../../hooks/useSearchDelay';
import {compactMeasureHeading} from '../../components/CompactHeading';
import React,{useEffect,useState} from 'react';
import {Button,MenuItem,Paper,Table,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import SearchPanel from '../../components/SearchPanel';
import SearchInput from '../../components/SearchInput';
import DateRangeSelector from '../../components/DateRangeSelector';
import ListPagination from '../../components/ListPagination';
import Alert from '../../components/AppNotice';
import {TableActionsHeader,TableActionsCell} from '../../components/TableActions';
import {RecordInteractionScope,RecordRow,RecordText,RecordOpenButton} from '../../components/RecordInteraction';
import DeleteActionButton from '../../components/DeleteActionButton';
import OrderShipmentDeleteDialog from '../../components/OrderShipmentDeleteDialog';
import {shipmentEditingText} from '../../constants/shipmentEditing';
import {useAppActions} from '../../context/AppContext';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import TableStatusRow from '../../components/TableStatusRow';
import OrderShipmentHistoryDetail,{ShipmentHistoryStatus} from '../../components/OrderShipmentHistoryDetail';
import {shipmentStyleLabel,shipmentNumber} from '../../components/OrderShipmentGrid';
import {orderShipmentHistoryText} from '../../constants/orderShipmentHistory';
import {shipmentHistoryMonth,shipmentHistoryItems} from '../../utils/orderShipmentHistory.mjs';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../utils/apiClient';

export default function OrderShipmentHistory(){const {activeOrgId}=useAuth();return <History key={activeOrgId} orgId={activeOrgId}/>;}
function History({orgId}){
 const {navigateToPath,showNotification}=useAppActions();
 const {languageCode}=useLanguage(),{active:isActive}=useRequestScopeContext(),t=orderShipmentHistoryText[languageCode]||orderShipmentHistoryText.en;
 const searchDelay=useSearchDelay();
 const [range,setRange]=useState(shipmentHistoryMonth),[q,setQ]=useState(''),[status,setStatus]=useState('active'),[page,setPage]=useState(0);
 const [data,setData]=useState({rows:[],total:0}),[loading,setLoading]=useState(true),[failure,setFailure]=useState(null),[reload,setReload]=useState(0),[selected,setSelected]=useState(null);
 const [removing,setRemoving]=useState(null),actions=shipmentEditingText[languageCode]||shipmentEditingText.en;
 const from=range.from?.format('YYYY-MM-DD')||'',to=range.to?.format('YYYY-MM-DD')||'';
 useEffect(()=>{
  if(!orgId||!isActive)return;
  let live=true;const controller=new AbortController();setLoading(true);setData({rows:[],total:0});setFailure(null);
  const timer=setTimeout(()=>requestJSON('/orders/shipment-history'+buildQueryString({orgId,from,to,q,status,page}),{skipCache:true,signal:controller.signal})
   .then(result=>{if(live)setData(result);}).catch(error=>{if(live&&error.name!=='AbortError')setFailure(error);}).finally(()=>{if(live)setLoading(false);}),searchDelay(q,200));
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[orgId,isActive,from,to,q,status,page,reload]);
 useWorkspaceRefreshOnEvent({orgId,topics:['orders','order-shipments'],isActive,isBlocked:!!removing,onRefresh:()=>setReload(value=>value+1)});
 const change=(setter,value)=>{setter(value);setPage(0);};
 const reset=()=>{setRange(shipmentHistoryMonth());setQ('');setStatus('active');setPage(0);};
 const itemSummary=row=>{const items=shipmentHistoryItems(row.lines);return items.length?shipmentStyleLabel(items[0])+(items.length>1?' '+t.more(items.length-1):''):'—';};
 return <AppPageContainer showWorkspaceViews title={t.title}><PageContentStack>
  <SearchPanel search={<SearchInput value={q} placeholder={t.search} onChange={event=>change(setQ,event.target.value)} inputProps={{maxLength:200}}/>}
   controls={<TextField select size="small" label={t.status} value={status} onChange={event=>change(setStatus,event.target.value)}>{['active','cancelled','all'].map(value=><MenuItem key={value} value={value}>{t[value]}</MenuItem>)}</TextField>}
   dates={<DateRangeSelector independentDateBounds languageCode={languageCode} startValue={range.from} endValue={range.to} onStartChange={date=>{if(!date||date.isValid())change(setRange,current=>({...current,from:date}));}} onEndChange={date=>{if(!date||date.isValid())change(setRange,current=>({...current,to:date}));}}/>} onReset={reset}/>
  {failure&&<Alert cause={failure} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.failed}</Alert>}
  <Paper variant="outlined" sx={{overflow:'hidden'}}><PageResultTable><Table data-table-kind="records" data-table-layout="fixed" size="small" sx={{minWidth:1180,tableLayout:'fixed'}}>
   <colgroup>{[110,112,130,150,220,100,190,120,104].map((width,index)=><col key={index} style={{width}}/>)}</colgroup>
   <TableHead><TableRow>{[t.status,t.date,t.order,t.customer,t.items,compactMeasureHeading(t.quantity),t.reference,t.creator].map((label,index)=><TableCell key={index} align={index===5?'right':'left'}>{label}</TableCell>)}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead>
   <RecordInteractionScope>
    {!data.rows.length&&<TableStatusRow colSpan={9} languageCode={languageCode} state={loading?'loading':failure?'error':'empty'}/>}
    {data.rows.map(row=><RecordRow key={row.id} recordKey={row.id} onOpen={()=>navigateToPath('/order/'+row.workOrderId+'/shipments?shipmentId='+encodeURIComponent(row.id))} openPresentation="page" openLabel={actions.edit} disabled={loading||!!removing}>
     <TableCell><ShipmentHistoryStatus shipment={row} languageCode={languageCode}/></TableCell><TableCell>{row.shipmentDate}</TableCell>
     <TableCell><Button size="small" disabled={loading||!!removing} onDoubleClick={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();navigateToPath('/order/'+row.workOrderId+'/shipment-status');}}>{row.orderNumber}</Button></TableCell>
     <TableCell><RecordText>{(languageCode==='ko'?row.customerNameKo:languageCode==='vi'?row.customerNameVi:row.customerName)||row.customerName}</RecordText></TableCell>
     <TableCell><RecordText>{itemSummary(row)}</RecordText></TableCell>
     <TableCell align="right">{shipmentNumber(row.lines.reduce((total,line)=>total+line.quantity,0))}</TableCell>
     <TableCell><RecordText>{row.transportReference||'—'}</RecordText></TableCell><TableCell><RecordText>{row.createdByName}</RecordText></TableCell>
     <TableActionsCell languageCode={languageCode} showOpen={false} previewAction={<RecordOpenButton iconOnly openPresentation="modal" aria-label={t.detail} disabled={loading||!!removing} onOpen={()=>setSelected(row)}/>}>{!row.cancelledAt&&<DeleteActionButton title={actions.remove} disabled={loading||!!removing} stopPropagation onClick={()=>setRemoving(row)}/>}</TableActionsCell>
    </RecordRow>)}
   </RecordInteractionScope>
  </Table></PageResultTable>
  <ListPagination languageCode={languageCode} previousDisabled={!page||loading} nextDisabled={(page+1)*50>=data.total||loading} onPrevious={()=>setPage(value=>value-1)} onNext={()=>setPage(value=>value+1)}><Typography variant="caption">{page+1} / {Math.max(1,Math.ceil(data.total/50))}</Typography></ListPagination>
  </Paper>
  {isActive&&selected&&<OrderShipmentHistoryDetail key={orgId+':'+selected.id} orgId={orgId} shipment={selected} languageCode={languageCode} onClose={()=>setSelected(null)}/>}
  {removing&&<OrderShipmentDeleteDialog key={orgId+':'+removing.id} active={isActive} orgId={orgId} shipment={removing} languageCode={languageCode} onClose={()=>{setRemoving(null);setReload(value=>value+1);}} onDeleted={()=>{setRemoving(null);setReload(value=>value+1);emitWorkspaceDataChanged({orgId,topics:['orders','order-shipments'],source:'shipment-history'});showNotification(actions.removed,'success');}}/>}
 </PageContentStack></AppPageContainer>;
}
