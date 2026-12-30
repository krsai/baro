import ExpenseLookupField from './ExpenseLookupField';
import React,{useEffect,useMemo,useState} from 'react';
import {Box} from '@mui/material';
import Alert from "./AppNotice";
import {requestJSON,buildQueryString} from '../utils/apiClient';
export default function ExpenseReferenceFields({line,orders,orgId,labels,disabled,orderDisabled=false,styleDisabled=false,production,hiddenOrder,hiddenStyle,languageCode,inline=false,onChange,onLoading}){
 const ids=line.linkedOrderIds??(line.workOrderId?[line.workOrderId]:[]);
 const links=line.linkedStyles??(line.styleId?[{workOrderId:line.workOrderId,styleId:line.styleId}]:[]);
 const [state,setState]=useState({key:'',styles:[],loading:false,error:false});
 const key=[...ids].sort((a,b)=>a-b).join(',');
 useEffect(()=>{
  let alive=true;
  if(!ids.length){setState({key,styles:[],loading:false,error:false});return;}
  setState(previous=>({...previous,key,loading:true,error:false}));
  Promise.all(ids.map(workOrderId=>requestJSON('/transaction-request-options'+buildQueryString({orgId,workOrderId}),{skipCache:true}).then(data=>data.styles.map(style=>({...style,workOrderId})))))
   .then(values=>{if(alive)setState({key,styles:values.flat(),loading:false,error:false});})
   .catch(()=>{if(alive)setState({key,styles:[],loading:false,error:true});});
  return()=>{alive=false;};
 },[key,orgId]);
 useEffect(()=>{onLoading?.(state.loading||state.error||state.key!==key);},[state.loading,state.error,state.key,key,onLoading]);
 const availableOrders=useMemo(()=>{
  const result=[...orders];
  for(const ref of line.referenceLinks||[])if(ref.workOrder&&!result.some(order=>order.dbId===ref.workOrderId))result.push({...ref.workOrder,dbId:ref.workOrderId});
  if(line.preservedReferences?.order&&!result.some(order=>order.dbId===line.workOrderId))result.push({...line.preservedReferences.order,dbId:line.workOrderId});
  return result;
 },[orders,line.referenceLinks,line.preservedReferences,line.workOrderId]);
 const availableStyles=useMemo(()=>{
  const result=state.key===key?state.styles:[];
  const retained=(line.referenceLinks||[]).filter(ref=>ref.style).map(ref=>({...ref.style,workOrderId:ref.workOrderId}));
  if(line.preservedReferences?.style)retained.push({...line.preservedReferences.style,workOrderId:line.workOrderId});
  return [...result,...retained.filter(ref=>ids.includes(ref.workOrderId)&&!result.some(style=>style.id===ref.id&&style.workOrderId===ref.workOrderId))];
 },[state,key,line.referenceLinks,line.preservedReferences,line.workOrderId]);
 const apply=(nextIds,nextLinks)=>{
  if(production){if(line.workOrderId&&!nextIds.includes(line.workOrderId))nextIds=[line.workOrderId,...nextIds];if(line.styleId&&!nextLinks.some(ref=>ref.workOrderId===line.workOrderId&&ref.styleId===line.styleId))nextLinks=[{workOrderId:line.workOrderId,styleId:line.styleId},...nextLinks];}
  const primary=nextLinks[0];
  const workOrderId=primary?.workOrderId||nextIds[0]||'',styleId=primary?.styleId||'';
  const primaryChanged=workOrderId!==line.workOrderId||styleId!==line.styleId;
  onChange(line.key,{linkedOrderIds:nextIds,linkedStyles:nextLinks,enabled:{...line.enabled,order:true,style:true},...(!production?{workOrderId,styleId,...(primaryChanged?{styleProcessId:'',styleProcessIds:[],assignmentPlanId:''}:{})}:{})});
 };
 const orderOptions=availableOrders.map(order=>({...order,label:order.orderNumber||String(order.dbId)}));
 const styleOptions=availableStyles.map(style=>({...style,label:`${style.name} (${style.code}) · ${availableOrders.find(order=>order.dbId===style.workOrderId)?.orderNumber||style.workOrderId}`}));
 return <><Box sx={{display:inline?'contents':'flex',flexWrap:'wrap',gap:2,'& > *':{width:inline?'100%':220,maxWidth:'100%',minWidth:0}}}>
 {!hiddenOrder&&<ExpenseLookupField multiple label={labels.order} languageCode={languageCode} options={orderOptions} value={orderOptions.filter(order=>ids.includes(order.dbId))} disabled={disabled||orderDisabled} getOptionKey={row=>row.dbId} getOptionLabel={row=>row.label} getCode={row=>row.orderNumber} columns={[{key:'order',label:labels.order,value:row=>row.label}]} onChange={values=>{const next=values.map(row=>row.dbId);apply(next,links.filter(ref=>next.includes(ref.workOrderId)));}}/>}
 {!hiddenStyle&&<ExpenseLookupField multiple label={labels.style} languageCode={languageCode} options={styleOptions} value={styleOptions.filter(style=>links.some(ref=>ref.workOrderId===style.workOrderId&&ref.styleId===style.id))} disabled={disabled||styleDisabled||!ids.length||state.loading} getOptionKey={row=>row.workOrderId+':'+row.id} getOptionLabel={row=>row.label} getCode={row=>row.code} columns={[{key:'style',label:labels.style,value:row=>row.label}]} onChange={values=>apply(ids,values.map(row=>({workOrderId:row.workOrderId,styleId:row.id})))}/>}
 </Box>{state.error&&<Alert severity="error">{labels.loadError}</Alert>}</>;
}
