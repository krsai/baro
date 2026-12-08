import React from 'react';
import {Box,Stack,Typography} from '@mui/material';
import {ApprovalSection} from './ApprovalDialogLayout';
import DocumentEvidenceFiles from './DocumentEvidenceFiles';
import {documentEvidence,documentEvidenceText} from '../utils/documentEvidence.mjs';
import {approvalEvidenceText,approvalPresentationText,isAccountingName} from '../utils/approvalPresentation.mjs';
import {accountingCodeDescription} from '../utils/accountingCode.mjs';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import {approvalReviewText} from '../constants/approvalReview';

// Review summaries read only the authorized request/issued snapshots. Full
// source rendering stays available, without placing an A4 sheet in every modal.
export default function ApprovalDocumentPreview({detail,source,orgId,languageCode,children}){
 const t=approvalReviewText[languageCode]||approvalReviewText.en,v=approvalPresentationText[languageCode]||approvalPresentationText.en;
 const money=(value,currency)=>value==null?'—':formatInvoiceMoney(String(value),currency);
 let facts=[],items=[],totals=[],evidence=[];
 if(detail.menu==='SHIPPING'){const job=source?.shipping||{};facts=[[v.document,job.number],[t.reference,[job.data?.origin,job.data?.destination].filter(Boolean).join(' \u2192 ')],[v.note,job.data?.cargo]];}
 if(detail.menu==='EXPENSE'){
  const doc=source?.document||{},lines=source?.costs||doc.items||[];
  facts=[[t.dateTransaction,doc.requestDate],[t.party,doc.partner?.name||doc.payeeEmployee?.name],...(doc.remark!==detail.reason?[[v.note,doc.remark]]:[])];
  totals=(doc.currencyTotals||[]).map(row=>money(row.amount,row.currency));
  evidence=documentEvidence(doc,lines);
  items=lines.map(row=>{
   const code=row.transactionCode,name=[code?.code,accountingCodeDescription(code,languageCode)].filter(Boolean).join(' · ');
   return {key:row.id,name:name||row.description,description:name&&!isAccountingName(row.description,code)?row.description:null,values:[`${row.quantity} × ${money(row.unitPrice,row.currency)}`,row.vatRate!=null?`${row.vatRate}%`:null,money(row.amount,row.currency)].filter(Boolean)};
  });
 }else if(detail.menu==='INVOICE'){
  const invoice=source?.invoice||source?.proposedInvoice||{},snapshot=invoice.snapshot||{},fields=snapshot.fields||{};
  facts=[[t.dateTransaction,fields.date],[v.seller,fields.seller?.name],[v.buyer,fields.buyer?.name],[v.note,fields.notes]];
  totals=(snapshot.currencyTotals||[{currencyCode:snapshot.currencyCode||invoice.currencyCode,total:snapshot.total??invoice.total}]).map(row=>money(row.total,row.currencyCode));
  items=(snapshot.lines||[]).map((row,index)=>({key:row.lineKey||row.key||index,name:row.description||row.styleName,values:[`${row.quantity} ${row.unit||''} × ${money(row.unitPrice,row.currencyCode||snapshot.currencyCode)}`,row.vatRate!=null?`${row.vatRate}%`:null,money(row.amount,row.currencyCode||snapshot.currencyCode)].filter(Boolean)}));
 }else{
  const entry=source?.entry,lines=entry?.documentEntries?.length?entry.documentEntries:entry?[entry]:(source?.rows||[]).filter(row=>row.entryKind==='BANK'),account=source?.account||{};
  evidence=documentEvidence(entry?.ledgerDocument||source,entry?.evidenceType==='FILE'?[entry]:[]);
  items=lines.map((row,index)=>{
   const currency=row.account?.currencyCode||source?.accounts?.find(account=>account.accountId===row.accountId)?.currency||account.currencyCode;
   return {key:row.id||row.clientKey||index,name:[row.transactionDate,t[row.direction],row.counterpartyName||row.counterparty?.name].filter(Boolean).join(' · '),description:row.remark||row.purpose,values:[row.account?.bankName||account.name,[row.accountingCode?.code,accountingCodeDescription(row.accountingCode,languageCode)].filter(Boolean).join(' · '),money(row.amount,currency)].filter(Boolean)};
  });
 }
 return <ApprovalSection title={detail.operation==='DELETE'&&detail.menu!=='INVOICE'?t.deleted:v.document} data-testid="approval-document-preview"><Stack spacing={1}>
  <Box component="dl" sx={{display:'grid',gridTemplateColumns:'auto minmax(0,1fr)',gap:.5,m:0}}>{facts.filter(([,value])=>value).map(([label,value])=><React.Fragment key={label}><Typography component="dt" variant="caption" color="text.secondary">{label}</Typography><Typography component="dd" variant="body2" sx={{m:0,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value}</Typography></React.Fragment>)}</Box>
  {totals.length>0&&<Typography variant="body2" fontWeight={600}>{v.total}: {totals.join(' / ')}</Typography>}
  {items.map((item,index)=><Box key={item.key} sx={{py:.5,borderTop:1,borderColor:'divider'}}><Typography variant="body2" fontWeight={600}>{index+1}. {item.name||'—'}</Typography>{item.description&&<Typography variant="body2" sx={{overflowWrap:'anywhere'}}>{item.description}</Typography>}<Typography variant="body2" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{item.values.join(' · ')}</Typography></Box>)}
  {evidence.length>0&&<Box><Typography variant="caption" color="text.secondary">{({ko:'증빙',en:'Evidence',vi:'Chứng từ'})[languageCode]||'Evidence'}</Typography>{evidence.some(item=>!item.path?.startsWith('/nas-evidence/'))&&<Typography variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{approvalEvidenceText(evidence.filter(item=>!item.path?.startsWith('/nas-evidence/')))}</Typography>}<DocumentEvidenceFiles orgId={orgId} value={evidence.filter(item=>item.path?.startsWith('/nas-evidence/'))} languageCode={languageCode} renderHeader={()=>null}/></Box>}
  {detail.menu==='EXPENSE'&&!evidence.length&&<Typography variant="body2" color="text.secondary">{(documentEvidenceText[languageCode]||documentEvidenceText.en).none}</Typography>}
  <Box component="details" data-approval-full-source><Typography component="summary" variant="body2" sx={{cursor:'pointer',color:'text.secondary'}}>{v.details}</Typography><Box sx={{pt:1,overflowX:'auto'}}>{children}</Box></Box>
 </Stack></ApprovalSection>;
}
