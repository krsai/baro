import React,{useEffect,useRef,useState} from 'react';
import {Autocomplete,Button,IconButton,Stack,TableCell,TableRow,TextField} from '@mui/material';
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
 const [current]=useState(()=>selectedPort(value,portCode)),[selected,setSelected]=useState(()=>selectedPort(value,portCode));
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
  requestJSON('/shipping-requests/ports'+buildQueryString({orgId,q:query,kind}),{skipCache:true}).then(result=>{if(alive)setRows(result.rows);}).catch((noticeFailure)=>{if(alive){setRows([]);(setNoticeErrorCause(noticeFailure), setError(true));}}).finally(()=>alive&&setLoading(false));
 },180);return()=>{alive=false;clearTimeout(timer);};},[orgId,query,reload,kind]);
 const choose=row=>{setSelected(row);setTerminalName(drafts.current.get(row.code)||'');if(optionalTerminal){setExpanded(old=>new Set([...old,row.code]));loadTerminals(row.code);}};
 const chooseTerminal=(row,name)=>{drafts.current.set(row.code,name);setSelected(row);setTerminalName(name);};
 const toggle=row=>{setExpanded(old=>{const next=new Set(old);if(next.has(row.code))next.delete(row.code);else next.add(row.code);return next;});loadTerminals(row.code);};
 const fields=[{key:'code',width:115,label:kind==='AIR'?t.airportCode:t.portCode,value:row=>row.code},{key:'name',label:kind==='AIR'?t.airportName:t.portName,value:row=>row.name},{key:'country',width:65,label:t.country,value:row=>row.country}];
 const columns=fields.map((column,index)=>index?column:{...column,value:row=><Stack component="span" direction="row" alignItems="center" gap={.5}><span>{row.code}</span>{selected?.code===row.code&&<CheckCircleOutline fontSize="small"/>}</Stack>});
 if(optionalTerminal)columns.push({key:'terminals',width:44,label:'',value:row=><IconButton size="small" disabled={disabled} aria-label={row.name+' '+t.savedTerminals} aria-expanded={expanded.has(row.code)} onClick={()=>toggle(row)}>{expanded.has(row.code)?<ExpandLess/>:<ExpandMore/>}</IconButton>});
 const renderTerminals=row=>{
  if(!optionalTerminal||!expanded.has(row.code))return null;
  const state=history[row.code]||{loading:true};
  const names=[...new Set([...(row.code===current?.code&&details?.label?[details.label]:[]),...(state.rows||[]).map(terminal=>terminal.name)])];
  if(state.loading)return <TableStatusRow colSpan={columns.length} loading languageCode={languageCode}/>;
  if(state.error)return <TableStatusRow  colSpan={columns.length} error languageCode={languageCode} onRetry={()=>{cache.current.delete(row.code);loadTerminals(row.code);}}/>;
  if(!names.length)return <TableStatusRow colSpan={columns.length} message={t.noSavedTerminals} languageCode={languageCode}/>;
  return <TableRow data-port-terminals={row.code}><TableCell colSpan={columns.length} sx={{pl:3,py:1}}><Stack spacing={.5}>{names.map(name=><Button key={name} size="small" disabled={disabled} aria-pressed={selected?.code===row.code&&terminalName===name} startIcon={selected?.code===row.code&&terminalName===name?<CheckCircleOutline fontSize="small"/>:undefined} sx={{justifyContent:'flex-start',textTransform:'none'}} onClick={()=>chooseTerminal(row,name)}>{name}</Button>)}</Stack></TableCell></TableRow>;
 };
 const choices=portChoices(rows,current,selected);
 return <ListDetailDialog open data-lookup-dialog="true" onClose={onClose} title={label} aria-label={label+' · '+t.locationSearch}
  search={<SearchInput sx={{width:'100%'}} value={query} onChange={event=>setQuery(event.target.value)} label={t.locationSearch}/>}
  list={<DialogRecordList errorCause={noticeErrorCause} sx={{'& table':{minWidth:480}}} rows={choices} columns={columns} selectedKey={selected?.id} onSelect={choose} loading={loading&&!current} error={error} onRetry={()=>setReload(v=>v+1)} languageCode={languageCode} disabled={disabled}
   renderAfterRow={renderTerminals}/> }
  frameDetail detailTitle={label} detail={<Stack spacing={2}><RecordDetails framed={false} fields={fields.map(column=>({key:column.key,label:column.label,value:selected?column.value(selected):''}))}/>{optionalTerminal&&<Autocomplete freeSolo fullWidth disabled={disabled||!selected} options={[...new Set([...(selected?.code===current?.code&&details?.label?[details.label]:[]),...(history[selected?.code]?.rows||[]).map(row=>row.name)])]} inputValue={terminalName} value={terminalName||null} onInputChange={(_,name,reason)=>{if(reason==='input'||reason==='clear'){setTerminalName(name);if(selected)drafts.current.set(selected.code,name);}}} onChange={(_,name)=>{if(selected)chooseTerminal(selected,name||'');}} renderInput={params=><TextField {...params} label={t.terminalName} autoComplete="off" inputProps={{...params.inputProps,maxLength:200,'data-text-case':'preserve'}}/>}/>}</Stack>}
  actions={<PageActions secondary={<Button onClick={onClose}>{t.close}</Button>} primary={<Button variant="contained" disabled={disabled||loading||error||!selected} onClick={()=>{onChange(selected.code===current?.code?value:selected.name+' ('+selected.code+')',selected.code,optionalTerminal?{...(selected.code===current?.code?details:{}),label:terminalName.trim()}:undefined);onClose();}}>{t.applyLocation}</Button>}/>}/>;
}
