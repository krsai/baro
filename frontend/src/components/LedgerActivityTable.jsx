import {hierarchyBranch} from './hierarchyStyles';
import FinancialRecordHeaders from './FinancialRecordHeaders';
import {TableActionsCell} from './TableActions';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from './RecordInteraction';
import TableStatusRow from './TableStatusRow';
import GlobalNotice from "./AppNotice";
import {ledgerAccountingSummary} from '../utils/ledgerAccountingSummary.mjs';
import {ledgerFlowText} from '../constants/ledgerFlow';
import {accountingDirectionText,matchesAccountingDirection} from '../constants/accountingDirection';
import React from 'react';
import {Stack, Table, TableCell, TableContainer, TableHead, TableRow, Typography} from '@mui/material';
import DeleteActionButton from './DeleteActionButton';
import {accountingCodeDescription} from '../utils/accountingCode.mjs';
import {formatLedgerAmount} from '../utils/bankLedgerMoney.mjs';
import {ACCOUNTING_CODE_TEXT} from '../constants/accountingCode';
import {changeApprovalText} from '../constants/changeApprovals';
const NameCell=({children})=><TableCell sx={{maxWidth:0}}><Typography component="span" variant="inherit" title={children} data-ledger-name sx={{display:'block',minWidth:0,overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}>{children}</Typography></TableCell>;
const CurrencyText=({children})=><Typography component="span" variant="inherit" title={children} data-ledger-currency sx={{display:'block',minWidth:0,overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}>{children}</Typography>;

export default function LedgerActivityTable({rows=[],loading,text:t,labels:l,currencyLabel,languageCode,onEdit,onEditKey,onDelete}){
 const warning=(code,direction)=>!matchesAccountingDirection(code,direction)&&<GlobalNotice severity="warning">{(accountingDirectionText[languageCode]||accountingDirectionText.en).mismatch}</GlobalNotice>;
 const flow=ledgerFlowText[languageCode]||ledgerFlowText.en;
 const change=changeApprovalText[languageCode]||changeApprovalText.en;
 const amountWidth=Math.max(112,...rows.map(row=>formatLedgerAmount(row.amount,row.currencyCode).length*7+16));
 const columns=[{title:t.transactionDate,width:96},{title:flow.from,width:'11%'},{title:flow.to,width:'11%'},{title:l.codeDescription,width:'16%'},{title:(ACCOUNTING_CODE_TEXT[languageCode]||ACCOUNTING_CODE_TEXT.en).code,width:'10%'},{title:<CurrencyText>{currencyLabel}</CurrencyText>,width:64,numeric:true,sx:{width:64,minWidth:64}},{title:t.IN,width:'12%',numeric:true},{title:t.OUT,width:'12%',numeric:true},{title:t.createdBy,width:'8%'},{title:'',width:104}];
 const interaction=row=>({'data-cancelled':!!row.voidedAt,hover:!row.voidedAt,disabled:loading||!!row.voidedAt,sx:{cursor:row.voidedAt?'default':'pointer'}});
 return <TableContainer><Table data-table-kind="records" size="small" data-testid="ledger-activity-table" data-table-layout="columns" sx={{minWidth:0,width:'100%',tableLayout:'auto','& [data-ledger-amount]':{minWidth:amountWidth,textOverflow:'clip'}}}>
  <colgroup>{columns.map((column,index)=><col key={index} style={column.width?{width:column.width}:undefined}/>)}</colgroup>
  <TableHead><TableRow><FinancialRecordHeaders columns={columns} languageCode={languageCode}/></TableRow></TableHead>
  <RecordInteractionScope>
   {!rows.length&&<TableStatusRow colSpan={columns.length} languageCode={languageCode} state={loading?"loading":"empty"}/>}
   {rows.map(row=>{const summary=ledgerAccountingSummary(row,languageCode);
    const lines=row.settlementLines||[];
    const loss=row.direction==='IN'&&row.evidenceType==='INVOICE'&&/^0+(?:\.0+)?$/.test(String(row.amount))
     &&lines.length===1&&lines[0].kind==='WRITEOFF'?lines[0]:null;
    return <React.Fragment key={row.id}>
    <RecordRow openPresentation="page" recordKey={row.id} onOpen={()=>onEdit(row)} {...interaction(row)}>
     <TableCell sx={{whiteSpace:'nowrap'}}><RecordText  >{row.transactionDate}</RecordText>{row.voidedAt&&<Typography variant="caption" display="block">{l.deleted}</Typography>}</TableCell>
     <TableCell sx={{overflowWrap:'anywhere'}}>{row.direction==='OUT'?row.accountName:row.evidenceType==='ADJUSTMENT'?'—':row.currentCounterpartyName||row.counterpartyName||'—'}</TableCell><TableCell sx={{overflowWrap:'anywhere'}}>{row.direction==='IN'?row.accountName:row.evidenceType==='ADJUSTMENT'?'—':row.currentCounterpartyName||row.counterpartyName||'—'}</TableCell><TableCell title={summary.descriptionTitle} sx={{overflowWrap:'anywhere'}}>
      {loss?<SettlementDescription label={l.WRITEOFF} detail={loss} currency={row.currencyCode}/>:summary.description}{row.voidedAt&&<Typography variant="caption" display="block">{row.voidReason}</Typography>}</TableCell><TableCell title={summary.codeTitle} sx={{textOverflow:'clip'}}><Typography component="span" variant="inherit" data-ledger-code-summary sx={{whiteSpace:'nowrap'}}>{summary.code}</Typography>{warning(row.accountingCode,row.direction)}</TableCell><TableCell align="right" sx={{width:64,minWidth:64}}><CurrencyText>{row.currencyCode}</CurrencyText></TableCell>
     {['IN','OUT'].map(direction=><TableCell key={direction} data-ledger-amount={direction} align="right" sx={{whiteSpace:'nowrap',fontVariantNumeric:'tabular-nums'}}>{!loss&&row.direction===direction?formatLedgerAmount(row.amount,row.currencyCode):'—'}</TableCell>)}

     <NameCell>{row.createdByName||'—'}</NameCell>
     <TableActionsCell languageCode={languageCode} data-table-actions onDoubleClick={event=>event.stopPropagation()}>{!row.voidedAt&&onDelete&&<DeleteActionButton stopPropagation disabled={row.changePending} aria-label={change.requestDelete} title={row.changePending?change.pendingDeletionBlocked:change.requestDelete} onDoubleClick={event=>event.stopPropagation()} onClick={()=>onDelete(row)}/>}</TableActionsCell>
    </RecordRow>
    {!loss&&lines.map((detail,index)=><RecordRow openPresentation="page" key={detail.id} recordKey={row.id} onOpen={()=>onEdit(row)} {...interaction(row)} sx={{...interaction(row).sx,bgcolor:'action.hover'}}>
     <TableCell sx={hierarchyBranch({left:16,width:18,continued:index<lines.length-1})}/><TableCell>{row.accountName}</TableCell><TableCell>{row.currentCounterpartyName||row.counterpartyName||'—'}</TableCell>
     <TableCell><SettlementDescription label={accountingCodeDescription(detail.accountingCode,languageCode)||l[detail.kind]} detail={detail} currency={row.currencyCode}/></TableCell><TableCell>{detail.accountingCode?.code||'—'}{warning(detail.accountingCode,'OUT')}</TableCell><TableCell align="right" sx={{width:64,minWidth:64}}><CurrencyText>{row.currencyCode}</CurrencyText></TableCell><TableCell align="right">{'—'}</TableCell><TableCell align="right">{'—'}</TableCell><NameCell>{detail.createdByName||'—'}</NameCell><TableActionsCell languageCode={languageCode}/>
    </RecordRow>)}
   </React.Fragment>;})}
  </RecordInteractionScope>
 </Table></TableContainer>;
}

function SettlementDescription({label,detail,currency}){
 return <Stack direction="row" spacing={1} alignItems="baseline" justifyContent="space-between" sx={{whiteSpace:'nowrap'}}>
  <span>{label}</span>
  <Typography component="span" variant="inherit" sx={{fontVariantNumeric:'tabular-nums'}}>{formatLedgerAmount(detail.amount,currency)}</Typography>
 </Stack>;
}
