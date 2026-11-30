import React,{useEffect,useState} from 'react';
import {Button,LinearProgress,Paper,Stack,Typography} from '@mui/material';
import Alert from './AppNotice';
import {useLanguage} from '../context/LanguageContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {orderShipmentText} from '../constants/orderShipments';
import OrderShipmentGrid,{shipmentNumber} from './OrderShipmentGrid';
export function ShipmentTotals({data,text:t}){
 return <Stack direction={{xs:'column',sm:'row'}} spacing={2}>{['ordered','shipped','remaining',...(data.totals.excess>0?['excess']:[])].map(key=><Paper variant="outlined" key={key} sx={{p:2,flex:1}}><Typography variant="caption">{t[key]}</Typography><Typography variant="h6" align="right">{shipmentNumber(data.totals[key])}</Typography></Paper>)}</Stack>;
}
export default function OrderShipmentSummary({orgId,orderId,onRegister,registerDisabled=false}){
 const {languageCode}=useLanguage(),t=orderShipmentText[languageCode]||orderShipmentText.en;
 const [data,setData]=useState(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
 useEffect(()=>{let live=true;const controller=new AbortController();setData(null);setError(false);requestJSON('/orders/'+orderId+'/shipments'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(value=>{if(live)setData(value);}).catch(e=>{if(live&&e.name!=='AbortError')setError(true);});return()=>{live=false;controller.abort();};},[orgId,orderId,reload]);
 return <Stack spacing={2} data-testid="order-shipment-summary">{error?<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</Alert>:!data?<LinearProgress/>:<><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="h6">{data.order.orderNumber}</Typography>{onRegister&&<Button variant="outlined" disabled={registerDisabled} onClick={onRegister}>{t.title}</Button>}</Stack><ShipmentTotals data={data} text={t}/><OrderShipmentGrid data={data} text={t} languageCode={languageCode}/></>}</Stack>;
}
