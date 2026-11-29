import React,{useEffect,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,MenuItem,Stack,TextField} from '@mui/material';
import AppDialog from './AppDialog';
import LedgerDocumentPicker from './LedgerDocumentPicker';
import ReadOnlyField from './ReadOnlyField';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {evidenceInputText} from '../constants/evidenceInput';

const labels={ko:{row:'적용할 항목',type:'문서 종류',currency:'통화'},en:{row:'Target Item',type:'Document Type',currency:'Currency'},vi:{row:'Hạng Mục Áp Dụng',type:'Loại Hồ Sơ',currency:'Tiền Tệ'}};
const types=row=>row?.direction==='IN'?['INVOICE','OPENING']:['EXPENSE','PAYROLL','OPENING'];
export default function LedgerAppEvidencePicker({orgId,rows,accounts,languageCode,disabled,onClose,onSelect}){
 const eligible=rows.filter(row=>row.entryKind==='BANK'&&!row.feeForClientKey&&!['ADJUSTMENT','BANK_FEE'].includes(row.evidenceType)&&row.counterparty?.kind!=='ACCOUNT');
 const [key,setKey]=useState(eligible[0]?.clientKey||''),[type,setType]=useState(types(eligible[0]).includes(eligible[0]?.evidenceType)?eligible[0].evidenceType:types(eligible[0])[0]),[search,setSearch]=useState(null);
 const row=eligible.find(item=>item.clientKey===key),account=accounts.find(item=>item.id===row?.accountId);
 const t=labels[languageCode]||labels.en,ui=evidenceInputText[languageCode]||evidenceInputText.en,l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const stale=search&&(!row||search.accountId!==row.accountId||search.currencyCode!==account?.currencyCode||search.direction!==row.direction);
 useEffect(()=>{if(stale){setSearch(null);const next=eligible.find(item=>item.clientKey===key)||eligible[0];setKey(next?.clientKey||'');setType(types(next).includes(next?.evidenceType)?next.evidenceType:types(next)[0]);}},[Boolean(stale)]);
 if(search)return <LedgerDocumentPicker searchOnly orgId={orgId} currencyCode={search.currencyCode} direction={search.direction} type={search.type} value={row?.evidenceType===search.type?row.document:null} languageCode={languageCode} disabled={disabled||Boolean(stale)} onClose={()=>setSearch(null)} onChange={document=>{if(disabled||stale)return;onSelect(row,search.type,document);onClose();}}/>;
 return <AppDialog open onClose={onClose} fullWidth maxWidth="xs" aria-label={ui.app}>
  <DialogTitle>{ui.app}</DialogTitle>
  <DialogContent><Stack spacing={2} sx={{pt:1}}>
   <TextField select fullWidth size="small" label={t.row} value={row?key:''} disabled={disabled} onChange={event=>{const next=eligible.find(item=>item.clientKey===event.target.value);setKey(event.target.value);setType(types(next).includes(next?.evidenceType)?next.evidenceType:types(next)[0]);}}>{eligible.map(item=><MenuItem key={item.clientKey} value={item.clientKey}>{'#'+(rows.indexOf(item)+1)+' · '+(item.purpose||[item.amount||'\u2014',accounts.find(account=>account.id===item.accountId)?.currencyCode||'\u2014'].join(' '))}</MenuItem>)}</TextField>
   <TextField select fullWidth size="small" label={t.type} value={type} disabled={disabled||!row} onChange={event=>setType(event.target.value)}>{types(row).map(value=><MenuItem key={value} value={value}>{l[value]}</MenuItem>)}</TextField>
   <ReadOnlyField label={t.currency} value={account?.currencyCode}/>
  </Stack></DialogContent>
  <DialogActions><Button onClick={onClose}>{ui.cancel}</Button><Button variant="contained" disabled={disabled||!row||!account?.currencyCode||!types(row).includes(type)} onClick={()=>setSearch({accountId:row.accountId,currencyCode:account.currencyCode,direction:row.direction,type})}>{ui.open}</Button></DialogActions>
 </AppDialog>;
}
