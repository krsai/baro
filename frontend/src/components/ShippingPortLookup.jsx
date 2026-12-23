import React,{useEffect,useRef,useState} from 'react';
import {Autocomplete,Button,IconButton,Stack,TableCell,TableRow,TextField,Typography} from '@mui/material';
import Alert from './AppNotice';
import {shippingTerminalCatalogText} from '../constants/shippingTerminalCatalog';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {usePageDialogs} from './PageDialogProvider';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ExpandLess from '@mui/icons-material/ExpandLess';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import TableStatusRow from './TableStatusRow';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import RecordDetails from './RecordDetails';
import PageActions from './PageActions';
import SearchInput from './SearchInput';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {selectedPort,portChoices} from '../utils/shippingLocationChoices.mjs';
import {shippingEditorText} from '../constants/shippingEditor';

export default function ShippingPortLookup({label,onChange,onClose,orgId,languageCode,details,value,portCode,disabled,optionalTerminal=false,kind='SEA'}){
 const t=shippingEditorText[languageCode]||shippingEditorText.en;
 const catalogText=shippingTerminalCatalogText[languageCode]||shippingTerminalCatalogText.en;
 const dialogs=usePageDialogs(),editedPorts=useRef(new Set()),[dirtyTerminal,setDirtyTerminal]=useState(false);
 const initialData={address:details?.address||'',contactName:details?.contactName||'',phone:details?.phone||''};
 const [terminalData,setTerminalData]=useState(initialData),[saving,setSaving]=useState(false),[uncertain,setUncertain]=useState(false),[saveError,setSaveError]=useState(false),[saved,setSaved]=useState(false);
 const pending=useRef(null),saveLock=useRef(false),contacts=useRef(new Map());
 const blocked=disabled||saving||uncertain;
 useUnsavedChanges(dirtyTerminal||saving||uncertain);
 const close=async()=>{if(!blocked&&(!dirtyTerminal||await dialogs.confirm(t.discard,{purpose:'discard'})))onClose();};
 const markTerminalEdited=()=>{if(selected)editedPorts.current.add(selected.code);setDirtyTerminal(true);};
 const displayPort=row=>row&&kind==='SEA'?{...row,name:row.name.toUpperCase()}:row;
 const [current]=useState(()=>displayPort(selectedPort(value,portCode))),[selected,setSelected]=useState(current);
 const [terminalName,setTerminalName]=useState(current?details?.label||'':''),drafts=useRef(new Map(current?[[current.code,details?.label||'']]:[]));
 const [query,setQuery]=useState(''),[rows,setRows]=useState([]),[error,setError]=useState(false),[loading,setLoading]=useState(false),[reload,setReload]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const [expanded,setExpanded]=useState(new Set(current&&optionalTerminal?[current.code]:[])),[history,setHistory]=useState({}),cache=useRef(new Set()),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const loadTerminals=code=>{
  if(!optionalTerminal||kind!=='SEA'||cache.current.has(code))return;
  cache.current.add(code);setHistory(old=>({...old,[code]:{loading:true}}));
  requestJSON('/shipping-requests/ports/'+encodeURIComponent(code)+'/terminals'+buildQueryString({orgId}),{skipCache:true}).then(result=>{if(live.current)setHistory(old=>({...old,[code]:{rows:result.rows}}));}).catch(()=>{if(live.current)setHistory(old=>({...old,[code]:{error:true}}));});
 };
 useEffect(()=>{if(current&&optionalTerminal)loadTerminals(current.code);},[orgId,kind]);
 useEffect(()=>{let alive=true;setLoading(true);(setNoticeErrorCause(null), setError(false));const timer=setTimeout(()=>{
  requestJSON('/shipping-requests/ports'+buildQueryString({orgId,q:query,kind}),{skipCache:true}).then(result=>{if(alive)setRows(result.rows.map(displayPort));}).catch((noticeFailure)=>{if(alive){setRows([]);(setNoticeErrorCause(noticeFailure), setError(true));}}).finally(()=>alive&&setLoading(false));
 },180);return()=>{alive=false;clearTimeout(timer);};},[orgId,query,reload,kind]);
 const choose=row=>{if(blocked)return;setSelected(row);setTerminalName(drafts.current.get(row.code)||'');setTerminalData(contacts.current.get(row.code)||(row.code===current?.code?initialData:{address:'',contactName:'',phone:''}));setSaved(false);setSaveError(false);if(optionalTerminal){setExpanded(old=>new Set([...old,row.code]));loadTerminals(row.code);}};
 const chooseTerminal=async(row,name,data)=>{if(blocked||editedPorts.current.has(row.code)&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return;const next=data||{address:'',contactName:'',phone:''};editedPorts.current.delete(row.code);setDirtyTerminal(editedPorts.current.size>0);drafts.current.set(row.code,name);contacts.current.set(row.code,next);setSelected(row);setTerminalName(name);setTerminalData(next);setSaved(false);setSaveError(false);};
 const changeContact=(key,value)=>{const next={...terminalData,[key]:value};setTerminalData(next);if(selected)contacts.current.set(selected.code,next);markTerminalEdited();setSaved(false);};
 const saveTerminal=async()=>{
  if(saveLock.current||disabled||!selected||!terminalName.trim())return;
  saveLock.current=true;setSaving(true);setSaveError(false);
  pending.current=pending.current||{code:selected.code,body:JSON.stringify({id:crypto.randomUUID(),name:terminalName.trim(),data:terminalData})};
  try{const work=pending.current;const stored=await requestJSON('/shipping-requests/ports/'+encodeURIComponent(work.code)+'/terminals'+buildQueryString({orgId}),{method:'POST',body:work.body});pending.current=null;if(live.current){setTerminalName(stored.name);setTerminalData(stored.data);drafts.current.set(work.code,stored.name);contacts.current.set(work.code,stored.data);editedPorts.current.delete(work.code);setDirtyTerminal(editedPorts.current.size>0);setUncertain(false);setSaved(true);cache.current.delete(work.code);loadTerminals(work.code);}}
  catch(error){const unknown=!isDefinitiveRequestError(error);if(!unknown)pending.current=null;if(live.current){setUncertain(unknown);setSaveError(true);}}
  finally{saveLock.current=false;if(live.current)setSaving(false);}
 };
 const toggle=row=>{setExpanded(old=>{const next=new Set(old);if(next.has(row.code))next.delete(row.code);else next.add(row.code);return next;});loadTerminals(row.code);};
 const fields=[{key:'code',width:115,label:kind==='AIR'?t.airportCode:t.portCode,value:row=>row.code},{key:'name',label:kind==='AIR'?t.airportName:t.portName,value:row=>row.name},{key:'country',width:65,label:t.country,value:row=>row.country}];
 const columns=fields.map((column,index)=>index?column:{...column,value:row=><Stack component="span" direction="row" alignItems="center" gap={.5}><span>{row.code}</span>{selected?.code===row.code&&<CheckCircleOutline fontSize="small"/>}</Stack>});
 if(optionalTerminal)columns.push({key:'terminals',width:44,label:'',value:row=><IconButton size="small" disabled={blocked} aria-label={row.name+' '+t.savedTerminals} aria-expanded={expanded.has(row.code)} onClick={()=>toggle(row)}>{expanded.has(row.code)?<ExpandLess/>:<ExpandMore/>}</IconButton>});
 const renderTerminals=row=>{
  if(!optionalTerminal||!expanded.has(row.code))return null;
  const state=history[row.code]||{loading:true};
 const terminals=[...(state.rows||[])];
 if(row.code===current?.code&&details?.label&&!terminals.some(item=>item.name===details.label&&['address','contactName','phone'].every(key=>(item.data?.[key]||'')===initialData[key])))terminals.unshift({name:details.label,data:initialData});
  if(state.loading)return <TableStatusRow colSpan={columns.length} loading languageCode={languageCode}/>;
  if(state.error)return <TableStatusRow  colSpan={columns.length} error languageCode={languageCode} onRetry={()=>{cache.current.delete(row.code);loadTerminals(row.code);}}/>;
  if(!terminals.length)return <TableStatusRow colSpan={columns.length} message={t.noSavedTerminals} languageCode={languageCode}/>;
  return <TableRow data-port-terminals={row.code}><TableCell colSpan={columns.length} sx={{pl:3,py:1}}><Stack spacing={.5}>{terminals.map(item=><Button key={item.id||item.name} size="small" disabled={blocked} aria-pressed={selected?.code===row.code&&terminalName===item.name&&(!item.data||terminalData.address===item.data.address)} startIcon={selected?.code===row.code&&terminalName===item.name?<CheckCircleOutline fontSize="small"/>:undefined} sx={{justifyContent:'flex-start',textTransform:'none'}} onClick={()=>chooseTerminal(row,item.name,item.data)}>{[item.name,item.data?.address,item.data?.contactName,item.data?.phone].filter(Boolean).join(' · ')}</Button>)}</Stack></TableCell></TableRow>;
 };
 const terminalOptions=[...(history[selected?.code]?.rows||[])];
 if(selected?.code===current?.code&&details?.label&&!terminalOptions.some(item=>item.name===details.label&&['address','contactName','phone'].every(key=>(item.data?.[key]||'')===initialData[key])))terminalOptions.unshift({name:details.label,data:initialData});
 const choices=portChoices(rows,current,selected);
 return <ListDetailDialog open closeDisabled={blocked} data-lookup-dialog="true" onClose={close} title={label} aria-label={label+' · '+t.locationSearch}
  search={<SearchInput sx={{width:'100%'}} value={query} onChange={event=>setQuery(event.target.value)} label={t.locationSearch} disabled={blocked}/>}
  list={<DialogRecordList errorCause={noticeErrorCause} sx={{'& table':{minWidth:480}}} rows={choices} columns={columns} selectedKey={selected?.id} onSelect={choose} loading={loading&&!current} error={error} onRetry={()=>setReload(v=>v+1)} languageCode={languageCode} disabled={blocked}
   renderAfterRow={renderTerminals}/> }
  frameDetail detailTitle={label} detail={<Stack spacing={2}><RecordDetails framed={false} fields={fields.map(column=>({key:column.key,label:column.label,value:selected?column.value(selected):''}))}/>{optionalTerminal&&<Autocomplete freeSolo fullWidth disabled={blocked||!selected} options={terminalOptions} getOptionLabel={item=>typeof item==='string'?item:[item.name,item.data?.address,item.data?.contactName,item.data?.phone].filter(Boolean).join(' - ')} getOptionKey={item=>typeof item==='string'?item:item.id||item.name} isOptionEqualToValue={(item,value)=>item.name===(typeof value==='string'?value:value?.name)&&['address','contactName','phone'].every(key=>(item.data?.[key]||'')===(typeof value==='string'?terminalData[key]||'':value?.data?.[key]||''))} inputValue={terminalName} value={terminalName||null} onInputChange={(_,name,reason)=>{if(reason==='input'||reason==='clear'){setTerminalName(name);markTerminalEdited();setSaved(false);if(selected)drafts.current.set(selected.code,name);}}} onChange={(_,item)=>{if(selected)chooseTerminal(selected,typeof item==='string'?item:item?.name||'',typeof item==='object'?item?.data:undefined);}} renderInput={params=><TextField {...params} label={t.terminalName} autoComplete="off" inputProps={{...params.inputProps,maxLength:200,'data-text-case':'preserve'}}/>}/>}{optionalTerminal&&kind==='SEA'&&<><Typography variant="caption">{catalogText.hint}</Typography>{['address','contactName','phone'].map(key=><TextField key={key} fullWidth label={key==='address'?t.savedAddress:key==='contactName'?t.addressContact:t.addressPhone} value={terminalData[key]||''} disabled={blocked||!selected} slotProps={{htmlInput:{maxLength:key==='address'?1000:320}}} onChange={event=>changeContact(key,event.target.value)}/>)}{saveError&&<Alert severity="error">{catalogText.failed}</Alert>}{saved&&<Alert severity="success">{catalogText.saved}</Alert>}<Button disabled={disabled||saving||!selected||!terminalName.trim()||saved} onClick={saveTerminal}>{uncertain?t.retry:catalogText.save}</Button></>}</Stack>}
  actions={<PageActions secondary={<Button disabled={blocked} onClick={close}>{t.close}</Button>} primary={<Button variant="contained" disabled={blocked||loading||error||!selected} onClick={()=>{onChange(selected.code===current?.code?value:selected.name+' ('+selected.code+')',selected.code,optionalTerminal?{...(selected.code===current?.code?details:{}),...terminalData,label:terminalName.trim()}:undefined);onClose();}}>{t.applyLocation}</Button>}/>}/>;
}
