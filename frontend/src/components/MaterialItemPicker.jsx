import React,{useEffect,useRef,useState} from 'react';
import {Button,Stack} from '@mui/material';
import ExpenseLookupField from './ExpenseLookupField';
import LookupInput from './LookupInput';
import MaterialItemDialog from './MaterialItemDialog';
import AppNotice from './AppNotice';
import {useAuth} from '../context/AuthContext';
import {canAccessPath} from '../utils/accessControl';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {materialItemText,materialItemName,materialItemSpec} from '../constants/materialItems';

export default function MaterialItemPicker({orgId,baseId,context='EXPENSE',value,snapshot,onChange,languageCode,disabled=false,required=true,onBusyChange,selectVariants=false,autoOpen=false,searchOnly=false,onCancel,allowRegistration=true}){
 const auth=useAuth(),canRegister=allowRegistration&&selectVariants&&canAccessPath('/inventory/materials',auth),t=materialItemText[languageCode]||materialItemText.en;
 const [open,setOpen]=useState(false),[state,setState]=useState({key:'',rows:[],busy:false,error:false}),[reload,setReload]=useState(0),key=String(orgId)+':'+baseId+':'+context+':'+selectVariants;
 const currentKey=useRef(key),opened=useRef(false);currentKey.current=key;
 useEffect(()=>{currentKey.current=key;opened.current=false;setOpen(false);return()=>{currentKey.current=null;};},[key]);
 useEffect(()=>{let live=true;if(!orgId||!baseId||disabled){setState({key,rows:[],busy:false,error:false});onBusyChange?.(false);return;}
  setState({key,rows:[],busy:true,error:false});onBusyChange?.(required&&!value);
  requestJSON('/material-items/options'+buildQueryString({orgId,baseId,context,...(selectVariants?{variants:'1'}:{})}),{skipCache:true}).then(rows=>{if(live){setState({key,rows,busy:false,error:false});onBusyChange?.(false);}}).catch(()=>{if(live){setState({key,rows:[],busy:false,error:true});onBusyChange?.(required&&!value);}});
  return()=>{live=false;onBusyChange?.(false);};
 },[key,reload,disabled,onBusyChange]);
 useEffect(()=>{if(selectVariants&&autoOpen&&!disabled&&state.key===key&&!state.busy&&!state.error&&!opened.current){opened.current=true;setOpen(true);}},[autoOpen,disabled,selectVariants,state.key,state.busy,state.error,key]);
 const rows=state.key===key?state.rows:[],selected=rows.find(row=>row.id===value&&(!selectVariants||row.variantId===snapshot?.variantId))||(value&&snapshot?{id:value,variantId:snapshot.variantId,data:snapshot}:null);
 const label=row=>[materialItemName(row,languageCode),row.data?.itemOwnerSnapshot?.name,materialItemSpec(row)].filter(Boolean).join(' · ');
 const choose=row=>{setOpen(false);setState({key,rows:rows.some(item=>item.variantId===row.variantId)?rows:[...rows,row],busy:false,error:false});onBusyChange?.(false);onChange(row);};
 const close=()=>{setOpen(false);onCancel?.();};
 return <Stack spacing={1}>
  {selectVariants?<>{!searchOnly&&<LookupInput label={t.title} required={required} disabled={disabled||state.busy||state.error||state.key!==key} options={rows} value={selected} getLabel={label} getCode={row=>row.data?.baseSnapshot?.code} getOptionKey={row=>row.variantId||row.id} onChange={onChange} onSearch={()=>setOpen(true)} searchLabel={t.select}/>}
   {open&&<MaterialItemDialog {...{orgId,baseId,context,languageCode,canRegister}} onClose={close} onSelect={choose} onRegistered={()=>setReload(n=>n+1)}/>}
  </>:<ExpenseLookupField searchOnly={searchOnly} onSearchClose={onCancel} autoOpen={autoOpen&&state.key===key&&!state.busy&&!state.error} getOptionKey={row=>row.id} label={t.title} required={required} languageCode={languageCode} disabled={disabled||state.busy||state.error||state.key!==key} options={rows} value={selected} getOptionLabel={row=>materialItemName(row,languageCode)} getCode={row=>row.data?.nameEn} columns={[{key:'owner',label:t.owner,value:row=>row.data?.itemOwnerSnapshot?.name||''},{key:'name',label:t.name,value:row=>materialItemName(row,languageCode)},{key:'spec',label:t.spec,value:materialItemSpec},{key:'unit',label:t.unit,value:row=>materialItemName(row.data?.unit,languageCode)}]} onChange={onChange}/>}
  {state.error&&!open&&<AppNotice severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</AppNotice>}
 </Stack>;
}
