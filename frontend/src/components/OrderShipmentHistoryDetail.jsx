import React,{useEffect,useState} from 'react';
import {Button,DialogContent,LinearProgress,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import Dialog from './AppDialog';
import AppDialogTitle from './AppDialogTitle';
import AppNotice from './AppNotice';
import RecordDetails from './RecordDetails';
import StatusLabel from './StatusLabel';
import {shipmentLabel,shipmentStyleLabel,shipmentNumber} from './OrderShipmentGrid';
import {orderShipmentHistoryText} from '../constants/orderShipmentHistory';
import {orderShipmentText} from '../constants/orderShipments';
import {orderFinalSettlementText} from '../constants/orderFinalSettlement';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import useWorkspaceRefreshOnEvent from '../hooks/useWorkspaceRefreshOnEvent';

export function ShipmentHistoryStatus({shipment,languageCode}){
 const t=orderShipmentHistoryText[languageCode]||orderShipmentHistoryText.en,f=orderFinalSettlementText[languageCode]||orderFinalSettlementText.en;
 return <StatusLabel label={shipment.cancelledAt?t.cancelled:shipment.isFinal?f.finalClosed:t.active} tone={shipment.cancelledAt?'red':shipment.isFinal?'green':'default'}/>;
}
export default function OrderShipmentHistoryDetail({orgId,shipment,languageCode,onClose}){
 const t=orderShipmentHistoryText[languageCode]||orderShipmentHistoryText.en,g=orderShipmentText[languageCode]||orderShipmentText.en;
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[failure,setFailure]=useState(null),[missing,setMissing]=useState(false),[reload,setReload]=useState(0);
 useWorkspaceRefreshOnEvent({orgId,topics:['orders','order-shipments'],onRefresh:()=>setReload(value=>value+1)});
 useEffect(()=>{
  let live=true;const controller=new AbortController();setData(null);setFailure(null);setMissing(false);setLoading(true);
  requestJSON('/orders/'+encodeURIComponent(shipment.workOrderId)+'/shipments'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal})
   .then(result=>{if(live){const source=result.shipments.find(row=>row.id===shipment.id);if(source)setData({source,order:result.order});else setMissing(true);}})
   .catch(error=>{if(live&&error.name!=='AbortError')setFailure(error);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;controller.abort();};
 },[orgId,shipment.id,shipment.workOrderId,reload]);
 const source=data?.source,customer=data?.order.customerOrg;
 const customerName=(languageCode==='ko'?customer?.nameKo:languageCode==='vi'?customer?.nameVi:customer?.name)||customer?.name;
 const timestamp=value=>value?new Date(value).toLocaleString(({ko:'ko-KR',en:'en-GB',vi:'vi-VN'})[languageCode]||'en-GB',{timeZone:'Asia/Ho_Chi_Minh'}):'';
 return <Dialog open onClose={onClose} fullWidth maxWidth="lg">
  <AppDialogTitle languageCode={languageCode} onClose={onClose}>{t.detail}{data?' · '+data.order.orderNumber:''}</AppDialogTitle>
  <DialogContent><Stack spacing={2}>
   {loading&&<LinearProgress/>}
   {(failure||missing)&&<AppNotice cause={failure} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{missing?t.notFound:t.failed}</AppNotice>}
   {source&&<>
    <RecordDetails framed={false} fields={[
     {key:'status',label:t.status,value:<ShipmentHistoryStatus shipment={source} languageCode={languageCode}/>},
     {key:'date',label:t.date,value:source.shipmentDate},{key:'order',label:t.order,value:data.order.orderNumber},
     {key:'customer',label:t.customer,value:customerName},{key:'reference',label:t.reference,value:source.transportReference},
     {key:'creator',label:t.creator,value:source.createdByName},{key:'created',label:t.created,value:timestamp(source.createdAt)},
     {key:'remark',label:t.remark,value:source.remark},
     ...(source.cancelledAt?[{key:'cancelReason',label:t.cancelReason,value:source.cancellationReason},{key:'cancelledBy',label:t.cancelledBy,value:source.cancelledByName},{key:'cancelledAt',label:t.cancelledAt,value:timestamp(source.cancelledAt)}]:[]),
    ]}/>
    <TableContainer><Table data-table-kind="summary" data-table-layout="fixed" size="small" sx={{minWidth:650,tableLayout:'fixed'}}>
     <colgroup>{[260,140,90,90,100].map((width,index)=><col key={index} style={{width}}/>)}</colgroup>
     <TableHead><TableRow>{[t.style,t.color,t.gender,t.size,t.lineQuantity].map((label,index)=><TableCell key={index} align={index===4?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>
     <TableBody>{source.lines.map((line,index)=><TableRow key={index}>
      <TableCell>{shipmentStyleLabel(line.style)}</TableCell><TableCell>{shipmentLabel(line.color,languageCode)}</TableCell>
      <TableCell>{g[line.gender]||line.gender}</TableCell><TableCell>{line.size}</TableCell><TableCell align="right">{shipmentNumber(line.quantity)}</TableCell>
     </TableRow>)}</TableBody>
    </Table></TableContainer>
    <Typography variant="body2" sx={{textAlign:'right',fontWeight:600}}>{t.quantity}: {shipmentNumber(source.lines.reduce((total,line)=>total+line.quantity,0))}</Typography>
   </>}
  </Stack></DialogContent>
 </Dialog>;
}
