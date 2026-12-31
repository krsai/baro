import {PageResultTable} from '../../components/ResultViewport';
import TableStatusRow from '../../components/TableStatusRow';
import {freightText} from '../../constants/freight';
import {shippingState} from '../../utils/shippingState.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import SearchableSelect from '../../components/SearchableSelect';
import {Button,Chip,Stack,Table,TableBody,TableHead,TableRow,TableCell,Typography} from '@mui/material';
import AppPageContainer from '../../components/AppPageContainer';
import Alert from '../../components/AppNotice';
import LocalizedDateField from '../../components/LocalizedDateField';
import OrderShipmentGrid,{shipmentCellKey} from '../../components/OrderShipmentGrid';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import {canAccessPath} from '../../utils/accessControl';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {isDefinitiveRequestError} from '../../utils/requestFailure.mjs';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import {orderShipmentText} from '../../constants/orderShipments';
import useShippingRefresh from '../../hooks/useShippingRefresh';

const copy={
 ko:['출고 관리','주문번호 · 고객 검색','출고 이력','출고 저장 후 운송의뢰','주문별 출고 수량','물류사','운송번호','접수 상태','운송의뢰','결재 중','접수 대기','접수 완료','취소 포함','등록된 출고가 없습니다.','같은 고객의 출고 가능한 주문을 선택해 주세요.','각 주문의 잔량 안에서 수량을 입력해 주세요.','출고 저장','결과 재확인','조회하지 못했습니다.','출고 내역을 확인해 주세요.','삭제됨','잔량 입력','반려'],
 en:['Shipment Management','Order number · customer','Shipment History','Save and request shipping','Pieces by order','Forwarder','Job no.','Status','Request shipping','Pending approval','Awaiting receipt','Accepted','Cancellation included','No shipments yet.','Select eligible orders for the same customer.','Enter pieces within each order balance.','Save shipment','Check result','Could not load data.','Review shipment details.','Deleted','Fill balance','Rejected'],
 vi:['Quản lý xuất hàng','Đơn hàng · khách hàng','Lịch sử xuất hàng','Lưu và yêu cầu vận chuyển','Số lượng theo đơn','Đơn vị vận chuyển','Mã vận chuyển','Trạng thái','Yêu cầu vận chuyển','Chờ duyệt','Chờ tiếp nhận','Đã nhận','Có đơn đã hủy','Chưa có lần xuất hàng.','Chọn đơn hợp lệ của cùng khách hàng.','Nhập số lượng trong giới hạn còn lại.','Lưu xuất hàng','Kiểm tra lại','Không tải được dữ liệu.','Kiểm tra chi tiết xuất hàng.','Đã xóa','Điền số còn lại','Từ chối']
};
export default function ShipmentManagement(){
 const auth=useAuth();
 return <Manager key={auth.activeOrgId} orgId={auth.activeOrgId} shipping={canAccessPath('/shipping',auth)}/>;
}
function Manager({orgId,shipping}){
 const {languageCode}=useLanguage(),t=copy[languageCode]||copy.en,labels=orderShipmentText[languageCode]||orderShipmentText.en;
 const {navigateToPath}=useAppActions(),{active}=useRequestScopeContext(),[params,setParams]=useSearchParams();
 const [date,setDate]=useState(()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10));
 const [options,setOptions]=useState([]),[q,setQ]=useState(''),[details,setDetails]=useState([]),[values,setValues]=useState({});
 const [rows,setRows]=useState([]),[offset,setOffset]=useState(0),[reload,refresh]=useState(0);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const pending=useRef(null),live=useRef(false),started=useRef(null);
 const locked=busy||uncertain;
 useUnsavedChanges(!!details.length||locked);
 const get=(path,query)=>requestJSON('/orders/'+path+buildQueryString({orgId,...query}),{skipCache:true});
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useShippingRefresh({orgId,blocked:locked||!shipping,onRefresh:()=>refresh(v=>v+1)});
 useEffect(()=>{
  if(!active)return;
  let valid=true;
  const timer=setTimeout(()=>get('outbound-orders',{q}).then(data=>{if(valid)setOptions(data);}).catch(()=>valid&&setError(t[18])),200);
  return()=>{valid=false;clearTimeout(timer);};
 },[active,q,reload]);
 useEffect(()=>{
  if(!active||!shipping)return;
  let valid=true;
  get('shipment-batches',{offset}).then(data=>{if(valid)setRows(data);}).catch(()=>{if(valid){setRows([]);setError(t[18]);}});
  return()=>{valid=false;};
 },[active,shipping,offset,reload]);
 const select=async ids=>{
  if(locked)return;
  if(ids.length>50){setError(t[14]);return;}
  setBusy(true);setError('');
  try{
   const next=await Promise.all(ids.map(id=>details.find(d=>d.order.id===id)||get(id+'/shipments')));
   const customers=new Set(next.map(d=>d.order.customerId||d.order.buyerOrgId));
   if(customers.size>1||next.length>1&&customers.has(null)||next.some(d=>d.policy.excluded||d.finalShipment||!d.totals.remaining||['EDITING','SHIPPED','SETTLED'].includes(d.order.status)))throw Error();
   setDetails(next);setValues(old=>Object.fromEntries(ids.map(id=>[id,old[id]||{}])));
  }catch{setError(t[14]);}finally{setBusy(false);}
 };
 const initial=active&&params.get('orderId');
 useEffect(()=>{
  if(!initial){started.current=null;return;}
  if(!locked&&started.current!==initial){
   started.current=initial;
   if(!details.some(d=>d.order.id===Number(initial)))select([...details.map(d=>d.order.id),Number(initial)]);
   setParams({},{replace:true});
  }
 },[initial,locked]);
 const orders=details.map(({order,cells})=>({orderId:order.id,lines:cells.map(({itemId,size,gender})=>({itemId,size,gender,quantity:Number(values[order.id]?.[shipmentCellKey({itemId,size,gender})]||0)})).filter(l=>l.quantity!==0)}));
 const invalid=orders.some((o,i)=>!o.lines.length||o.lines.some(l=>!Number.isSafeInteger(l.quantity)||l.quantity<0||l.quantity>details[i].cells.find(c=>shipmentCellKey(c)===shipmentCellKey(l)).remaining));
 const [open,setOpen]=useState(null);
 useEffect(()=>{if(active&&open&&!locked&&!details.length){setOpen(null);navigateToPath(open);}},[active,open,locked,details]);
 const save=async()=>{
  if(busy||!orders.length||invalid||!date)return;
  setBusy(true);setError('');
  pending.current??={clientKey:'out_'+crypto.randomUUID(),shipmentDate:date,orders};
  try{
   const result=await requestJSON('/orders/shipment-batches'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(pending.current)});
   if(result?.batch!==pending.current.clientKey)throw Error();
   if(!live.current)return;
   pending.current=null;setUncertain(false);setDetails([]);setValues({});setOffset(0);refresh(v=>v+1);
   setOpen(shipping?'/shipping?shipmentBatch='+result.batch:'/shipment-history');
  }catch(e){
   const known=isDefinitiveRequestError(e);
   if(known)pending.current=null;
   setUncertain(!known);setError(known?t[19]:t[17]);
  }finally{setBusy(false);}
 };
 return <AppPageContainer showWorkspaceViews title={t[0]}>
 <Stack spacing={2}>
 <Stack direction={{xs:'column',md:'row'}} spacing={1} alignItems="stretch">
 <SearchableSelect multiple hideCode languageCode={languageCode} label={t[1]} getLookupValues={o=>[o.orderNumber,o.name||o.customerOrg?.name]} disabled={locked} sx={{flex:1,minWidth:220}} options={options}
 getOptionDisabled={o=>!!details.length&&(o.customerId||o.buyerOrgId)!==(details[0].order.customerId||details[0].order.buyerOrgId)}
 value={details.map(d=>d.order)} getOptionLabel={o=>[o.orderNumber,o.name||o.customerOrg?.name].filter(Boolean).join(' · ')}
 isOptionEqualToValue={(a,b)=>a.id===b.id} onInputChange={(_,v)=>setQ(v)} onChange={(_,v)=>select(v.map(o=>o.id))}
 />
 <LocalizedDateField label={labels.date} value={date} disabled={locked} onChange={e=>setDate(e.target.value)}/>
 <Button variant="contained" disabled={busy||!orders.length||invalid||!date} onClick={save}>{uncertain?t[17]:shipping?t[3]:t[16]}</Button>
 </Stack>
 {error&&<Alert severity="error">{error}</Alert>}
 {invalid&&<Alert severity="info">{t[15]}</Alert>}
 {details.map(({order,...rest},i)=><Stack key={order.id} spacing={0.5}>
 <Stack direction="row" alignItems="center" spacing={1}><Typography fontWeight={700}>{order.orderNumber}</Typography>
 <Chip size="small" label={orders[i].lines.reduce((a,l)=>a+l.quantity,0)+' PCS'}/>
 <Button disabled={locked} onClick={()=>setValues({...values,[order.id]:Object.fromEntries(rest.cells.map(c=>[shipmentCellKey(c),c.remaining||'']))})}>{t[21]}</Button></Stack>
 <OrderShipmentGrid data={details[i]} text={labels} languageCode={languageCode} values={values[order.id]} disabled={locked} remainingOnly onChange={(key,v)=>setValues(old=>({...old,[order.id]:{...old[order.id],[key]:v}}))}/>
 </Stack>)}
 {shipping&&<PageResultTable><Table data-table-kind="records" size="small"><TableHead><TableRow>{[labels.date,t[4],t[5],t[6],'HBL / Tracking',t[7]].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
 <TableBody>{rows.slice(0,50).map(r=><TableRow key={r.batch} hover>
 <TableCell>{r.day}</TableCell><TableCell>{r.orders.map(o=><Button key={o.id} disabled={locked} sx={{textDecoration:o.cancelled?'line-through':'none'}} onClick={()=>navigateToPath('/order/'+o.id+'/shipment-status')}>{o.number} · {o.qty} PCS</Button>)}</TableCell>
 <TableCell>{r.company||'—'}</TableCell><TableCell>{r.number||'—'}</TableCell><TableCell>{[r.bills,r.tracking].filter(Boolean).join(' · ')||'—'}</TableCell>
 <TableCell>{r.id?<Button disabled={locked} onClick={()=>navigateToPath('/shipping?id='+encodeURIComponent(r.id))}>{({ACCEPTED:t[11],REJECTED:t[22],PENDING:t[10]})[shippingState(r)]||(freightText[languageCode]||freightText.en)[shippingState(r)]||shippingState(r)}</Button>:r.used?t[20]:r.cancelled?t[12]:r.pending?t[9]:<Button disabled={locked} onClick={()=>navigateToPath('/shipping?shipmentBatch='+r.batch)}>{t[8]}</Button>}</TableCell>
 </TableRow>)}{!rows.length&&<TableStatusRow colSpan={6} languageCode={languageCode} state="empty" message={t[13]}/>}</TableBody></Table></PageResultTable>}
 {(offset>0||rows.length>50)&&<Stack direction="row"><Button disabled={!offset} onClick={()=>setOffset(offset-50)}>‹</Button><Button disabled={rows.length<=50} onClick={()=>setOffset(offset+50)}>›</Button></Stack>}
 </Stack></AppPageContainer>;
}
