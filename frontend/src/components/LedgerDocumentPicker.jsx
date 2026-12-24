import LedgerEvidenceDetails,{ledgerEvidenceLabels} from './LedgerEvidenceDetails';
import React,{useEffect,useState} from 'react';
import {Button,CircularProgress,Typography} from '@mui/material';
import Alert from "./AppNotice";
import LookupSearchDialog from './LookupSearchDialog';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {bankLedgerMessages} from '../constants/bankLedgerMessages';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
export default function LedgerDocumentPicker({orgId,currencyCode,type,value,disabled,languageCode,onChange,compact=false,direction,searchOnly=false,onClose,multiple=false,onConfirm,maxSelected=50,searchTools,editingEntryId,linkedRows=[]}){
 const t=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const [selected,setSelected]=useState([]);
 const [open,setOpen]=useState(searchOnly),[search,setSearch]=useState(''),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 useEffect(()=>{setOpen(searchOnly);setRows([]);setSelected([]);},[orgId,currencyCode,type,searchOnly]);
 useEffect(()=>{setRows([]);(setNoticeErrorCause(null), setError(false));if(!open||(!currencyCode&&!searchOnly)){setBusy(false);return;}let alive=true;const controller=new AbortController();setBusy(true);
  const timer=setTimeout(()=>requestJSON('/bank-ledger/evidence/search'+buildQueryString({orgId,currencyCode,type,direction,editingEntryId,search:search.trim()}),{skipCache:true,signal:controller.signal}).then(result=>{if(alive)setRows(result.documents);}).catch(e=>{if(alive&&e.name!=='AbortError')(setNoticeErrorCause(e), setError(true));}).finally(()=>{if(alive)setBusy(false);}),250);
  return()=>{alive=false;clearTimeout(timer);controller.abort();};
 },[open,search,orgId,currencyCode,type,direction,editingEntryId,searchOnly]);
 const isLinked=candidate=>linkedRows.some(row=>row.evidenceType===type&&(row.document?.id===candidate.id||row.expenseItems?.some(item=>candidate.items?.some(line=>line.id===item.itemId))));
 const displayRows=linkedRows.length?[...rows.filter(isLinked),...rows.filter(row=>!isLinked(row))]:rows;
 const linkedDocument=displayRows.find(isLinked);
 return <>{!searchOnly&&<Button variant="outlined" size="small" startIcon={compact?undefined:<SearchOutlined/>} disabled={disabled||!currencyCode} title={value?.reference||t.link} onClick={()=>{setSearch('');setOpen(true);}} sx={{minWidth:0,maxWidth:'100%',justifyContent:'flex-start',color:'text.primary',borderColor:'divider','& .MuiButton-startIcon':{color:'text.secondary'}}}><Typography variant="body2" noWrap>{compact?(value?t.connected:t.unlinked):value?.reference||t.link}</Typography></Button>}
 <LookupSearchDialog highlightedKey={linkedDocument&&(linkedDocument.selectionKey||linkedDocument.id)} getOptionKey={row=>row.selectionKey||row.id} searchTools={searchTools} multiple={multiple} selected={selected} getOptionDisabled={row=>multiple&&selected.length>=maxSelected&&!selected.some(item=>(item.selectionKey||item.id)===(row.selectionKey||row.id))} onConfirm={multiple?()=>{if(!disabled&&selected.length){onConfirm(selected);setOpen(false);}}:undefined} confirmDisabled={disabled||busy||error||(multiple&&!selected.length)} confirmLabel={multiple?t.link+' ('+selected.length+')':undefined} tableMinWidth={460} open={open&&!disabled} onClose={()=>{setOpen(false);onClose?.();}} title={t.link+' · '+t[type]} query={search} onQueryChange={setSearch} searchLabel={t.search} searchInputProps={{maxLength:200}} languageCode={languageCode} options={error||busy?[]:displayRows} filterOptions={items=>items} loading={busy} feedback={error?<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error">{(bankLedgerMessages[languageCode]||bankLedgerMessages.en).failed}</Alert>:busy?<CircularProgress size={22}/>:undefined} renderDetails={row=><LedgerEvidenceDetails document={row} type={type} currencyCode={currencyCode} languageCode={languageCode}/>} columns={[{key:'reference',label:t[type],value:row=>row.reference},{key:'payee',label:(ledgerEvidenceLabels[languageCode]||ledgerEvidenceLabels.en).party,value:row=>row.payee,render:row=><><Typography variant="body2">{row.payee}</Typography>{row.employeeStatus==='TERMINATED'&&<Typography variant="caption" color="text.secondary">{({ko:'\uD1F4\uC0AC\uC790',en:'Former employee',vi:'\u0110\u00e3 ngh\u1ec9 vi\u1ec7c'}[languageCode]||'Former employee')}</Typography>}</>},{key:'amount',label:t.total,align:'right',width:130,value:row=>formatLedgerMoney(row.amount,row.currencyCode||currencyCode)}]} onSelect={row=>{if(multiple)setSelected(current=>current.some(item=>(item.selectionKey||item.id)===(row.selectionKey||row.id))?current.filter(item=>(item.selectionKey||item.id)!==(row.selectionKey||row.id)):[...current,row]);else{onChange(row);setOpen(false);}}}/></>;
}
