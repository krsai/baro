import React from 'react';
import {Box,Table,TableHead,TableBody,TableFooter,TableRow,TableCell,TableContainer,Typography,Button} from '@mui/material';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
import {formatNumericValue} from '../utils/numericPresentation.mjs';
import {convertAccountBalances} from '../utils/accountBalanceConversion.mjs';
import {cashflowShare,cashflowNativeTotals} from '../utils/accountCashflowDetail.mjs';

const text={
 ko:{industry:'세부 업종',total:'합계',overall:'전체 {direction} 합계',overallShare:'전체 {direction} 대비',share:'상세 합계 대비'},
 en:{industry:'Industry',total:'Total',overall:'Total {direction}',overallShare:'Share of total {direction}',share:'Share of detail total'},
 vi:{industry:'Ngành chi tiết',total:'Tổng',overall:'Tổng {direction}',overallShare:'Tỷ lệ tổng {direction}',share:'Tỷ lệ trong chi tiết'}
};
export default function AccountCashflowDetail({item,industries,direction,total,overallTotal,code,rates,languageCode,t,name,onOpen}){
 const labels=text[languageCode]||text.en,kind=direction.toLowerCase(),directionLabel=direction==='IN'?t.in:t.out;
 const entries=item.entries.filter(row=>row.direction===direction),nativeTotals=cashflowNativeTotals(entries);
 const percent=value=>{const share=cashflowShare(value,total);return share===null?'—':formatNumericValue(share)+'%';};
 const overallShare=cashflowShare(total,overallTotal);
 const amount=(value,currency=code)=>formatLedgerMoney(value,currency);
 return <Box data-cashflow-detail>
  <Box data-cashflow-detail-summary sx={{display:'flex',flexWrap:'wrap',gap:3,mb:2}}>
   <Box><Typography variant="caption" color="text.secondary">{labels.total} ({code})</Typography><Typography fontWeight={700}>{amount(total)}</Typography></Box>
   <Box><Typography variant="caption" color="text.secondary">{labels.overall.replace('{direction}',directionLabel)} ({code})</Typography><Typography>{amount(overallTotal)}</Typography></Box>
   <Box><Typography variant="caption" color="text.secondary">{labels.overallShare.replace('{direction}',directionLabel)}</Typography><Typography fontWeight={700}>{overallShare===null?'—':formatNumericValue(overallShare)+'%'}</Typography></Box>
  </Box>
  <TableContainer sx={{mb:2}}><Table data-cashflow-industry-detail data-table-kind="summary" size="small">
   <TableHead><TableRow><TableCell>{labels.industry}</TableCell><TableCell align="right">{directionLabel}</TableCell><TableCell align="right">{labels.share}</TableCell></TableRow></TableHead>
   <TableBody>{industries.map(row=><TableRow key={row.itemKey}><TableCell>{name(row)}</TableCell><TableCell align="right">{amount(row[kind])}</TableCell><TableCell align="right">{percent(row[kind])}</TableCell></TableRow>)}</TableBody>
   <TableFooter><TableRow sx={{'& td':{fontWeight:700,color:'text.primary'}}}><TableCell>{labels.total}</TableCell><TableCell align="right">{amount(total)}</TableCell><TableCell align="right">{percent(total)}</TableCell></TableRow></TableFooter>
  </Table></TableContainer>
  <TableContainer><Table data-cashflow-entry-detail data-table-kind="summary" data-table-layout="wide" size="small" sx={{minWidth:950}}>
   <TableHead><TableRow>{[t.date,t.account,t.party,t.item,t.purpose,t.currency,directionLabel,labels.share].map((label,index)=><TableCell key={index} align={index>=5?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>
   <TableBody>{entries.map(row=><TableRow key={row.id+':'+(row.itemId||row.id)}>
    <TableCell>{onOpen?<Button size="small" onClick={()=>onOpen(row.id)}>{row.date}</Button>:row.date}</TableCell><TableCell>{row.accountName}</TableCell><TableCell>{row.counterparty||'—'}</TableCell><TableCell>{row.code||t.uncoded}</TableCell><TableCell>{name(row)}</TableCell><TableCell align="right">{row.currencyCode}</TableCell><TableCell align="right" sx={{whiteSpace:'nowrap'}}>{amount(row.amount,row.currencyCode)}</TableCell><TableCell align="right">{percent(convertAccountBalances([{currencyCode:row.currencyCode,balance:row.amount}],code,rates))}</TableCell>
   </TableRow>)}</TableBody>
   <TableFooter>{nativeTotals.map(row=><TableRow key={row.currencyCode} sx={{'& td':{fontWeight:700,color:'text.primary'}}}><TableCell colSpan={5}>{t.sum}</TableCell><TableCell align="right">{row.currencyCode}</TableCell><TableCell align="right" sx={{whiteSpace:'nowrap'}}>{amount(row.amount,row.currencyCode)}</TableCell><TableCell align="right">{percent(convertAccountBalances([{currencyCode:row.currencyCode,balance:row.amount}],code,rates))}</TableCell></TableRow>)}</TableFooter>
  </Table></TableContainer>
 </Box>;
}
