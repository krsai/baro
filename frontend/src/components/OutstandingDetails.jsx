import React,{Fragment,useState} from 'react';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import {Box,Button,ButtonBase,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {useAuth} from '../context/AuthContext';
import {canAccessPath} from '../utils/accessControl';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
import {decimal,outstandingGroups,units} from '../utils/outstandingGroups.mjs';
import TableStatusRow from './TableStatusRow';

const labels={
 ko:['거래처 검색','건수','수금액','지급액','조정액','합계','회수 예정일','지급 예정일','대손','수수료','기초 조정','비용신청','급여','대표 회계 코드','할인','배분 미확정','기한 경과','조정액은 대손·수수료·할인·기초 조정 등입니다.'],
 en:['Search by party','Count','Received','Paid','Adjustments','Total','Collection due','Payment due','Write-off','Fee','Opening adjustment','Expense request','Payroll','Main code','Discount','Unallocated','Overdue','Adjustments include write-offs, fees, discounts and opening adjustments.'],
 vi:['Tìm đối tác','Số mục','Đã thu','Đã chi','Điều chỉnh','Tổng','Hạn thu','Hạn chi','Xóa nợ','Phí','Điều chỉnh đầu kỳ','Đề nghị chi','Lương','Mã chính','Chiết khấu','Chưa phân bổ','Quá hạn','Điều chỉnh gồm xóa nợ, phí, chiết khấu và điều chỉnh đầu kỳ.'],
};
const money=(value,code)=>formatLedgerMoney(typeof value==='bigint'?decimal(value):value,code);
const link={p:0,minWidth:0,minHeight:0,typography:'body2',textTransform:'none',fontVariantNumeric:'tabular-nums'};
function Amount({value,code,bold,onClick,late}){
 const text=money(value,code);
 return <TableCell align="right" sx={{whiteSpace:'nowrap',fontVariantNumeric:'tabular-nums',fontWeight:bold?700:400,color:late?'error.main':undefined}}>
  {onClick?<Button size="small" sx={link} onClick={onClick}>{text}</Button>:text}
 </TableCell>;
}
function toggle(set,key){
 set(current=>current.includes(key)?current.filter(k=>k!==key):[...current,key]);
}

export default function OutstandingDetails({rows,payable,asOf,t,languageCode,onNavigate,renderLines}){
 const auth=useAuth();
 const [query,setQuery]=useState('');
 const [expanded,setExpanded]=useState([]);
 const [payments,setPayments]=useState([]);
 const [search,count,received,paid,adjusted,total,collectionDue,paymentDue,loss,fee,opening,expense,payroll,mainCode,discount,unallocated,overdue,hint]=labels[languageCode]||labels.en;
 const {groups,totals}=outstandingGroups(rows,query);
 const cashLabel=payable?paid:received;
 const late=row=>row.dueDate&&row.dueDate<asOf&&units(row.balance)>0n;
 const openLink=(path,text)=>path&&canAccessPath(path,auth)?<Button size="small" sx={link} onClick={()=>onNavigate(path)}>{text}</Button>:text;
 const headers=names=><TableHead><TableRow>{names.map((name,i)=><TableCell key={i} colSpan={i===0?2:1} align={i>=names.length-4?'right':'left'} sx={{whiteSpace:'nowrap'}}>{name}</TableCell>)}</TableRow></TableHead>;
 const amounts=(row,detail=false)=>{
  const reveal=detail&&(row.entries.length||row.other!==0n)?()=>toggle(setPayments,row.key):undefined;
  return <>
   <Amount code={row.currencyCode} value={row.debt}/>
   <Amount code={row.currencyCode} value={row.cash} onClick={row.entries?.length&&row.cash!==0n?reveal:undefined}/>
   <Amount code={row.currencyCode} value={row.adjustment} onClick={row.adjustment!==0n||row.entries?.length&&row.cash===0n?reveal:undefined}/>
   <Amount code={row.currencyCode} value={row.balance} bold={!detail} late={detail&&late(row)}/>
  </>;
 };
 const documents=group=>group.rows.map(row=>{
   const path=row.documentId&&(payable?'/outsourcing-record/edit/request/':'/invoices/')+encodeURIComponent(row.documentId);
   const kind={OPENING:t.openingSource,INVOICE:t.invoiceSource,EXPENSE_REQUEST:expense,PAYROLL:payroll}[row.source];
   return <Fragment key={row.key}>
    <TableRow data-outstanding-document={row.key}>
     <TableCell sx={{whiteSpace:'nowrap'}}>
      <Box sx={{display:'flex',alignItems:'baseline',gap:.75}}>
       <Typography variant="caption" color="text.secondary">{kind}</Typography>
       {openLink(path,row.number||'—')}
      </Box>
     </TableCell>
     <TableCell colSpan={2} sx={{whiteSpace:'nowrap'}}>
      <Box sx={{display:'flex',gap:1.5,flexWrap:'wrap',color:'text.secondary',typography:'caption'}}>
       <span>{t.receivableDate} {String(row.issuedDate||(!payable&&row.date)||'').slice(0,10)||'—'}</span>
       <Box component="span" sx={{color:late(row)?'error.main':undefined}}>
        {payable?paymentDue:collectionDue} <span>{row.dueDate||'—'}</span>{late(row)&&' · '+overdue}
       </Box>
      </Box>
     </TableCell>
     <TableCell data-outstanding-lines aria-label={t.purpose} sx={{overflowWrap:'anywhere',minWidth:100}}>
      {row.representativeCode&&<Typography variant="caption">{mainCode} · {row.representativeCode}</Typography>}
      {row.lines?.length?renderLines(row.lines):row.reason}
      {row.hasUnlinkedReceipt&&<Typography variant="caption" color="warning.main" display="block">{t.separate} · {money(row.separateReceived,row.currencyCode)}</Typography>}
     </TableCell>
     {amounts(row,true)}
    </TableRow>
    {payments.includes(row.key)&&<TableRow><TableCell colSpan={8} sx={{bgcolor:'action.hover'}}>
     {row.entries.map((e,i)=><Box key={e.entryId||i} sx={{display:'flex',gap:2,flexWrap:'wrap',alignItems:'center'}}>
      {openLink(e.entryId&&'/bank-ledger/edit/'+encodeURIComponent(e.entryId),e.date||'—')}
      <span>{cashLabel} {money(e.cash,row.currencyCode)}</span>
      {[[loss,e.writeOff],[fee,e.fee],[discount,e.discount],[unallocated,e.unallocated]].map(([label,value])=>units(value)!==0n&&<span key={label}>{label} {money(value,row.currencyCode)}</span>)}
     </Box>)}
     {row.other!==0n&&<Typography variant="body2">{opening} {money(row.other,row.currencyCode)}</Typography>}
    </TableCell></TableRow>}
   </Fragment>;
  });
 return <>
  <Box sx={{display:'flex',alignItems:'center',gap:1.5,flexWrap:'wrap',mb:1.5}}>
   <TextField type="search" size="small" label={search} value={query} onChange={e=>setQuery(e.target.value)}/>
   {groups.some(g=>g.adjustment!==0n)&&<Typography color="text.secondary" variant="caption">{hint}</Typography>}
  </Box>
  <TableContainer><Table size="small" data-table-kind="summary" sx={{minWidth:920,'& [data-outstanding-document] > td:first-of-type':{pl:4},'& [data-outstanding-document] > td':{py:.5}}}>
   {headers([t.party,count,t.currency,t.debt,cashLabel,adjusted,t.balance])}
   <TableBody>
    {groups.map(g=>{
     const open=expanded.includes(g.key);
     return <Fragment key={g.key}>
      <TableRow hover data-record-interaction="expand" data-outstanding-group onClick={()=>toggle(setExpanded,g.key)} sx={{cursor:'pointer'}}>
       <TableCell colSpan={2}>
        <ButtonBase aria-expanded={open} sx={{gap:.5,color:'text.primary',textAlign:'left',borderRadius:1,'&.Mui-focusVisible':{outline:'2px solid',outlineColor:'primary.main'}}}>
         {open?<KeyboardArrowDownIcon fontSize="small" color="action"/>:<KeyboardArrowRightIcon fontSize="small" color="action"/>}
         <span>{g.party||'—'}</span>
        </ButtonBase>
       </TableCell>
       <TableCell>{g.count}</TableCell><TableCell>{g.currencyCode}</TableCell>{amounts(g)}
      </TableRow>
      {open&&documents(g)}
     </Fragment>;
    })}
    {!groups.length&&<TableStatusRow colSpan={8} languageCode={languageCode} state="empty"/>}
    {totals.map(row=><TableRow key={row.key} data-outstanding-total sx={{bgcolor:'action.hover'}}>
      <TableCell colSpan={2} sx={{fontWeight:700}}>{row.credit&&!payable?t.credit:total}</TableCell><TableCell>{row.count}</TableCell><TableCell>{row.currencyCode}</TableCell>{amounts(row)}
    </TableRow>)}
   </TableBody>
  </Table></TableContainer>
 </>;
}
