import ReferenceExchangeRateInfo from '../../components/ReferenceExchangeRateInfo';
import AccountLedgerDialog from '../../components/AccountLedgerDialog';
import {explainUserNotice} from '../../utils/userNotice';
import {formatNumericValue} from '../../utils/numericPresentation.mjs';
import {keyboardAction} from '../../utils/keyboardPolicy.mjs';
import Dialog from '../../components/AppDialog';
import TableStatusRow from '../../components/TableStatusRow';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Box,Button,Tab,Tabs,CircularProgress,DialogTitle,DialogContent,DialogActions,LinearProgress,MenuItem,Paper,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from '../../components/AppNotice';
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import CashPlanWidget from '../../components/CashPlanWidget';
import AccountBalanceChart from '../../components/AccountBalanceChart';
import AccountCashflowChart from '../../components/AccountCashflowChart';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {formatLedgerMoney} from '../../utils/bankLedgerMoney.mjs';
import {convertAccountBalances,convertAccountFinalBalance} from '../../utils/accountBalanceConversion.mjs';
import {accountCashflowItems,accountCashflowTotal,accountCashflowNet,cashflowColor,cashflowSegments,categorizeCashflow} from '../../utils/accountCashflow.mjs';
import {accountOverviewText} from '../../constants/accountOverview';
const Money=({value,code,bold=false,...props})=><TableCell {...props} align="right" sx={{whiteSpace:'nowrap',fontWeight:bold?700:undefined,fontVariantNumeric:'tabular-nums'}}>{formatLedgerMoney(value,code)}</TableCell>;
const Header=({labels,numericFrom=1})=><TableHead><TableRow>{labels.map((label,index)=><TableCell key={index} align={index>=numericFrom?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>;
const Section=({title,children,actions,testId,bodySx,panelRef})=><Paper ref={panelRef} data-testid={testId} variant="outlined" sx={{minWidth:0,overflow:'hidden',height:'100%',...bodySx}}><Box data-section-header sx={{px:1.5,py:1,minHeight:52,boxSizing:'border-box',flexShrink:0,display:'flex',alignItems:'center',gap:1}}><Typography variant="h6" sx={{flex:1}}>{title}</Typography>{actions}</Box>{children}</Paper>;
const grid={display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:'repeat(2,minmax(0,1fr))'},gap:2,alignItems:'stretch'};
export default function AccountOverview(){const {activeOrgId}=useAuth();return <Report key={activeOrgId} orgId={activeOrgId}/>;}
function Report({orgId}){
 const {languageCode}=useLanguage(),{navigateToPath,showNotification}=useAppActions(),t=accountOverviewText[languageCode]||accountOverviewText.en;
 const reportRef=useRef(null),[details,setDetails]=useState(null),[capturing,setCapturing]=useState(false),[active,setActive]=useState(null);
 const [ledgerAccount,setLedgerAccount]=useState(null);
 const statusPanelRef=useRef(null),layoutRef=useRef(null);
 const hoverClose=useRef(null);
 const cancelHoverClose=()=>clearTimeout(hoverClose.current);
 const showCashflow=value=>{
  cancelHoverClose();
  if(value)setActive(value);
  else hoverClose.current=setTimeout(()=>setActive(null),650);
 };
 useEffect(()=>()=>clearTimeout(hoverClose.current),[]);
 const [outstandingTab,setOutstandingTab]=useState('receivable');
 const [data,setData]=useState(null),[error,setError]=useState(false),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[months,setMonths]=useState(1),[fx,setFx]=useState(null),[fxError,setFxError]=useState(false);
 const [noticeFxErrorCause,setNoticeFxErrorCause]=useState(null);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 useWorkspaceRefreshOnEvent({orgId,topics:['account-overview','bank-ledger','business-accounts','expense-requests','expense-approvals','issued-invoices'],isBlocked:capturing||!!details,onRefresh:()=>setReload(n=>n+1)});
 useEffect(()=>{if(!orgId)return;let alive=true;const controller=new AbortController();setLoading(true);(setNoticeErrorCause(null), setError(false));requestJSON('/bank-ledger/overview'+buildQueryString({orgId,months}),{skipCache:true,signal:controller.signal}).then(result=>{if(alive)setData(result);}).catch(e=>{if(alive&&e.name!=='AbortError')(setNoticeErrorCause(e), setError(true));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;controller.abort();};},[orgId,reload,months]);
 useEffect(()=>{if(!orgId)return;let alive=true;const controller=new AbortController();(setNoticeFxErrorCause(null), setFxError(false));requestJSON('/bank-ledger/exchange-rates'+buildQueryString({orgId}),{skipCache:true,signal:controller.signal}).then(result=>{if(alive)setFx(result);}).catch(e=>{if(alive&&e.name!=='AbortError'){setFx(null);(setNoticeFxErrorCause(e), setFxError(true));}});return()=>{alive=false;controller.abort();};},[orgId,reload]);
 useEffect(()=>{const panel=statusPanelRef.current,layout=layoutRef.current;if(!panel||!layout)return;const measure=()=>layout.style.setProperty('--account-widget-height',Math.ceil(panel.getBoundingClientRect().height)+'px');measure();const observer=new ResizeObserver(measure);observer.observe(panel);return()=>observer.disconnect();},[!!data]);
 const code='VND',accounts=data?.accounts||[],selected='';
 const points=useMemo(()=>(data?.history||[]).map(row=>({date:row.date,balance:convertAccountBalances((row.accounts||[]).filter(a=>!selected||a.accountId===selected).map(a=>({...a,currencyCode:accounts.find(item=>item.id===a.accountId)?.currencyCode})),code,fx?.rates)})),[data?.history,accounts,selected,code,fx?.rates]);
 const categorized=useMemo(()=>categorizeCashflow(data?.cashflowGroups,{unclassified:{nameKo:'구분 미확정',nameEn:'Unclassified',nameVi:'Chưa phân loại'}}),[data?.cashflowGroups]);
 const items=useMemo(()=>accountCashflowItems(categorized,selected,code,fx?.rates),[categorized,selected,code,fx?.rates]);
 const shares=useMemo(()=>Object.fromEntries(['in','out'].map(direction=>[direction,items.some(row=>row[direction]===null)?null:new Map(cashflowSegments(items,direction).map(row=>[row.itemKey,formatNumericValue((row.ratio*100).toFixed(1))+'%']))])),[items]);
 const breakdown=(itemKey,kind)=>accountCashflowItems(categorized.filter(group=>group.itemKey===itemKey&&group.direction===kind).map(group=>({
  ...group,...group.sourceIndustry,itemKey:group.sourceIndustry?.itemKey||(group.sourceIndustry?.id?'INDUSTRY:'+group.sourceIndustry.id:group.sourceIndustry?'UNCLASSIFIED':group.itemKey),
 })),selected,code,fx?.rates);
 const activeItem=items.find(row=>row.itemKey===active?.itemKey),detailItem=items.find(row=>row.itemKey===details?.itemKey),name=row=>row?.[{ko:'nameKo',en:'nameEn',vi:'nameVi'}[languageCode]]||row?.nameEn||row?.code||t.uncoded;
 const totalBalance=data?convertAccountBalances(data.currencyTotals,code,fx?.rates):null,chartReady=points.every(row=>row.balance!==null),flowsReady=items.every(row=>row.in!==null&&row.out!==null),flowAvailable=Array.isArray(data?.cashflowGroups);
 const finalBalance=data?convertAccountFinalBalance(data.currencyTotals,data.outstandingTotals,code,fx?.rates):null;
 const outstandingSummary=data?['receivable','payable',...(data.outstandingTotals.some(row=>Number(row.customerCredit??0)!==0)?['customerCredit']:[])].map(kind=>({kind,value:convertAccountBalances(data.outstandingTotals.map(row=>({currencyCode:row.currencyCode,balance:row[kind]??'0'})),code,fx?.rates)})):[];
 const cashflowNet=flowAvailable&&flowsReady?accountCashflowNet(items,code,fx?.rates):null;
 const outstanding=rows=><TableContainer><Table data-table-kind="summary" data-table-layout="wide" size="small" sx={{minWidth:600}}><Header labels={[t.party,t.currency,t.debt,t.matched,t.balance]}/><TableBody>{rows.map(row=><TableRow key={`${row.partyKind||'PARTNER'}:${row.partyId}:${row.currencyCode}`}><TableCell><Typography variant="body2">{row.party}</Typography>{row.references.map(ref=><Typography key={ref.kind+':'+ref.id} variant="caption" sx={{display:'block'}}>{ref.number}</Typography>)}{row.hasUnlinkedReceipt&&<Typography variant="caption" color="warning.main" display="block">{t.separate}: {formatLedgerMoney(row.separateReceived,row.currencyCode)}</Typography>}</TableCell><TableCell align="right">{row.currencyCode}</TableCell><Money value={row.debt} code={row.currencyCode}/><Money value={row.matched} code={row.currencyCode}/><Money value={row.balance} code={row.currencyCode} bold/></TableRow>)}{!rows.length&&<TableStatusRow colSpan={5} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer>;
 const receivableTable=rows=><TableContainer><Table data-table-kind="summary" data-table-layout="wide" size="small" sx={{minWidth:850}}>
  <Header labels={[t.receivableDate,t.receivableSource,t.reference,t.party,t.currency,t.debt,t.matched,t.balance]} numericFrom={4}/>
  <TableBody>{rows.map(row=><TableRow key={row.key}>
   <TableCell>{String(row.date||'').slice(0,10)||'—'}</TableCell><TableCell>{row.source==='OPENING'?t.openingSource:t.invoiceSource}</TableCell>
   <TableCell><Typography variant="body2">{row.number||'—'}</Typography>{row.reason&&<Typography variant="caption" display="block">{row.reason}</Typography>}{row.hasUnlinkedReceipt&&<Typography variant="caption" color="warning.main" display="block">{t.separate}: {formatLedgerMoney(row.separateReceived,row.currencyCode)}</Typography>}</TableCell>
   <TableCell>{row.party}</TableCell><TableCell align="right">{row.currencyCode}</TableCell><Money value={row.debt} code={row.currencyCode}/><Money value={row.matched} code={row.currencyCode}/><Money value={row.balance} code={row.currencyCode} bold/>
  </TableRow>)}{!rows.length&&<TableStatusRow colSpan={8} languageCode={languageCode} state="empty"/>}</TableBody>
 </Table></TableContainer>;
 const payableLabels=({
  ko:['지급 요청일','비용신청번호','대표 회계 코드','신청 총액','지급액','미지급액'],
  en:['Requested payment date','Expense request no.','Main accounting code','Request total','Paid','Unpaid'],
  vi:['Ngày đề nghị chi','Số đề nghị chi','Mã kế toán chính','Tổng đề nghị','Đã chi','Còn phải chi'],
 })[languageCode];
 const payableTable=rows=><TableContainer><Table data-table-kind="summary" data-table-layout="wide" size="small" sx={{minWidth:960}}>
  <Header labels={[payableLabels[0],payableLabels[1],t.party,payableLabels[2],t.purpose,t.currency,...payableLabels.slice(3)]} numericFrom={5}/>
  <TableBody>{rows.map(row=><TableRow key={row.key}>
   <TableCell sx={{whiteSpace:'nowrap'}}>{row.date||'—'}</TableCell><TableCell sx={{whiteSpace:'nowrap'}}>{row.number||'—'}</TableCell>
   <TableCell>{row.party}</TableCell><TableCell>{row.representativeCode||'—'}</TableCell>
   <TableCell sx={{minWidth:140,overflowWrap:'anywhere'}}>{row.lines.length?row.lines.map((line,index)=><Typography key={index} variant="body2">{line}</Typography>):'—'}</TableCell>
   <TableCell align="right">{row.currencyCode}</TableCell><Money value={row.debt} code={row.currencyCode}/><Money value={row.matched} code={row.currencyCode}/><Money value={row.balance} code={row.currencyCode} bold/>
  </TableRow>)}{!rows.length&&<TableStatusRow colSpan={9} languageCode={languageCode} state="empty"/>}</TableBody>
 </Table></TableContainer>;
 const capture=async()=>{setCapturing(true);try{const {default:html2canvas}=await import('html2canvas');const canvas=await html2canvas(reportRef.current,{backgroundColor:'#ffffff',scale:Math.min(window.devicePixelRatio||1,2),ignoreElements:element=>element.hasAttribute('data-capture-hide')});const link=document.createElement('a');link.download='account-overview-'+data.asOf+'.png';link.href=canvas.toDataURL('image/png');link.click();}catch (noticeFailure){showNotification(explainUserNotice(noticeFailure, t.captureFailed, languageCode),'error');}finally{setCapturing(false);}};
 return <AppPageContainer title={t.title} titleActions={<Box sx={{display:'flex',alignItems:'center',gap:1}}><TextField id="overview-period" select size="small" sx={{minWidth:120}} label={t.days} value={months} disabled={loading} onChange={e=>setMonths(Number(e.target.value))}>{[1,3,6,12].map(value=><MenuItem key={value} value={value}>{value} {t.monthUnit}</MenuItem>)}</TextField><Button variant="outlined" disabled={loading||!data||capturing} onClick={capture}>{t.capture}</Button></Box>}><Box ref={reportRef} aria-busy={loading}><PageContentStack>
  {error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.failed}</Alert>}{loading&&(data?<LinearProgress/>:<CircularProgress size={24}/>)}
  {data&&<>
   {fxError&&<Alert cause={noticeFxErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.fxUnavailable}</Alert>}
   <ReferenceExchangeRateInfo snapshot={fx} languageCode={languageCode}/>
   <Box ref={layoutRef} data-testid="account-overview-layout" sx={{display:'grid',gap:2,'--account-widget-chart-min':{xs:'244px',lg:'0px'},gridTemplateRows:{xs:'none',lg:'repeat(2,var(--account-widget-height,auto))'}}}>
   <Box data-testid="account-overview-top" sx={grid}>
    <Section testId="balance-chart-panel" bodySx={{display:'flex',flexDirection:'column',minHeight:{xs:320,lg:0}}} title={t.chart}><Box sx={{px:2,pb:2,flex:1,minHeight:{xs:220,lg:0}}}>{chartReady?<AccountBalanceChart fillHeight minHeight={0} key={code+':'+selected+':'+months} points={points} currencyCode={code} label={t.chart}/>:<Typography color="text.secondary">{fxError?t.fxUnavailable:'...'}</Typography>}</Box></Section>
    <Section panelRef={statusPanelRef} testId="account-status-panel" bodySx={{height:'auto',alignSelf:'start'}} title={t.accountStatus} actions={<Button size="small" onClick={()=>setDetails('accounts')}>{t.details}</Button>}>
     <TableContainer><Table data-table-kind="summary" size="small" sx={{minWidth:340,'& tr':{height:40},'& th,& td':{py:.75,verticalAlign:'middle'},'& td button':{p:0,height:'auto',minWidth:0,minHeight:0,lineHeight:'inherit',textAlign:'left',justifyContent:'flex-start'}}}><Header labels={[t.account,t.currency,t.current]}/><TableBody>{accounts.map(row=><TableRow key={row.id}><TableCell><Button size="small" disabled={loading} onClick={()=>setLedgerAccount(row)}>{row.name}</Button></TableCell><TableCell align="right">{row.currencyCode}</TableCell><Money value={row.currentBalance} code={row.currencyCode}/></TableRow>)}
      <TableRow data-testid="all-account-balance-row" sx={{bgcolor:'action.hover'}}><TableCell sx={{fontWeight:700}}>{t.totalBalance}</TableCell><TableCell align="right">{code}</TableCell><Money data-testid="all-account-balance" value={totalBalance} code={code} bold/></TableRow>
      {outstandingSummary.map(({kind,value})=><TableRow key={kind} data-testid={kind+'-balance-row'}><TableCell><Button size="small" onClick={()=>{setOutstandingTab(kind==='payable'?'payable':'receivable');setDetails('outstanding');}}>{kind==='customerCredit'?t.credit:t[kind]}</Button></TableCell><TableCell align="right">{code}</TableCell><Money value={value} code={code} bold/></TableRow>)}
      <TableRow data-testid="final-balance-row" sx={{bgcolor:'action.hover'}}><TableCell sx={{fontWeight:700}}>{t.finalBalance}</TableCell><TableCell align="right">{code}</TableCell><Money data-testid="final-balance" value={finalBalance} code={code} bold/></TableRow>
     </TableBody></Table></TableContainer>
    </Section>
   </Box>
   <Box data-testid="account-overview-bottom" sx={grid}>
    <Section testId="cashflow-charts-panel" bodySx={{position:'relative',display:'flex',flexDirection:'column'}} title={t.cashflow}>
     {!flowAvailable?<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.flowUnavailable}</Alert>:!flowsReady?<Typography sx={{p:2}} color="text.secondary">{fxError?t.fxUnavailable:'...'}</Typography>:<Box sx={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:1,px:1,pb:1,flex:1,alignItems:'center'}}>{[['in','IN',t.in],['out','OUT',t.out]].map(([direction,kind,title])=>{
      const previewKind=kind==='IN'?'OUT':'IN',previewDirection=previewKind.toLowerCase(),previewOpen=active?.direction===previewKind;
      return <Box key={direction} data-cashflow-slot={kind} sx={{position:'relative',minWidth:0}}>
       <Box inert={previewOpen} aria-hidden={previewOpen||undefined} onPointerEnter={()=>showCashflow({direction:kind,source:'charts'})} onPointerLeave={()=>showCashflow(null)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))showCashflow(null);}}>
        <AccountCashflowChart size={{xs:260,lg:'min(300px, calc(var(--account-widget-height,492px) - 140px))'}} items={items} direction={direction} title={title} total={accountCashflowTotal(items,kind,code,fx?.rates)} currencyCode={code} active={active?.direction===kind?activeItem?.itemKey:null} onActive={key=>showCashflow({itemKey:key,direction:kind,source:'charts'})} onSelect={key=>{cancelHoverClose();setActive(null);setDetails({itemKey:key,direction:kind});}} getName={name} empty={t.empty}/>
       </Box>
       {previewOpen&&<Box data-cashflow-list={previewKind} role="region" aria-label={t[previewDirection]+' / '+t.byItem} onPointerEnter={cancelHoverClose} onPointerLeave={()=>showCashflow(null)} onFocus={cancelHoverClose} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))showCashflow(null);}} onKeyDown={event=>{if(keyboardAction(event,'lookup')==='dismiss'){cancelHoverClose();setActive(null);}}} sx={{position:'absolute',inset:0,zIndex:1,bgcolor:'background.paper',border:1,borderColor:'divider',borderRadius:1,overflowY:'auto',overscrollBehavior:'contain',boxShadow:1}}>
        <Typography variant="subtitle2" sx={{px:1,py:1,position:'sticky',top:0,bgcolor:'background.paper',zIndex:1}}>{t[previewDirection]} / {t.byItem}</Typography>
        <Table size="small" data-table-kind="summary" sx={{'& th,& td':{px:.75,py:.5},tableLayout:'fixed'}}><TableHead><TableRow><TableCell>{t.item}</TableCell><TableCell align="right" sx={{width:'24%'}}>%</TableCell><TableCell align="right" sx={{width:'38%'}}>{t[previewDirection]}</TableCell></TableRow></TableHead><TableBody>
         {items.filter(row=>row.entries.some(entry=>entry.direction===previewKind)).map(row=><TableRow key={row.itemKey} data-cashflow-row={row.itemKey} data-direction={previewKind} selected={active?.itemKey===row.itemKey} hover sx={{opacity:active?.itemKey&&active.itemKey!==row.itemKey ? 0.3 : 1}}><TableCell><Button size="small" onFocus={()=>showCashflow({itemKey:row.itemKey,direction:previewKind,source:'items'})} onPointerEnter={()=>showCashflow({itemKey:row.itemKey,direction:previewKind,source:'items'})} onClick={()=>{cancelHoverClose();setActive(null);setDetails({itemKey:row.itemKey,direction:previewKind});}} sx={{minWidth:0,textAlign:'left',justifyContent:'flex-start',textTransform:'none',whiteSpace:'normal',overflowWrap:'anywhere',height:'auto',px:0}}><Box component="span" sx={{width:8,height:8,borderRadius:'50%',bgcolor:cashflowColor(row.itemKey),mr:.5,flexShrink:0}}/>{[row.code,name(row)].filter(Boolean).join(' / ')}</Button></TableCell><TableCell align="right" sx={{fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{shares[previewDirection]?.get(row.itemKey)??'—'}</TableCell><TableCell align="right" sx={{fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{formatLedgerMoney(row[previewDirection],code)}</TableCell></TableRow>)}
         {!items.some(row=>row.entries.some(entry=>entry.direction===previewKind))&&<TableStatusRow colSpan={3} languageCode={languageCode} state="empty"/>}
        </TableBody></Table>
       </Box>}
      </Box>;
     })}</Box>}
     {cashflowNet!==null&&<Box data-testid="cashflow-net" sx={{textAlign:'center',px:2,pb:2,flexShrink:0}}><Typography variant="caption" color="text.secondary">{t.change} </Typography><Typography component="span" variant="body2" fontWeight={700} sx={{fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{!cashflowNet.startsWith('-')&&cashflowNet!=='0'&&cashflowNet!=='0.00'?'+':''}{formatLedgerMoney(cashflowNet,code)}</Typography></Box>}
    </Section>
    <CashPlanWidget data={data} code={code} rates={fx?.rates} languageCode={languageCode}/>

   </Box>
   </Box>
  </>}
 </PageContentStack></Box>
 <Dialog open={Boolean(details)} onClose={()=>setDetails(null)} fullWidth maxWidth="lg"><DialogTitle>{details==='outstanding'?t.outstanding:details==='accounts'?t.balances:detailItem?[details.direction==='IN'?t.in:t.out,detailItem.code,name(detailItem)].filter(Boolean).join(' · '):t.byItem}</DialogTitle><DialogContent dividers>{data&&(details==='outstanding'?<><Tabs value={outstandingTab} onChange={(_event,value)=>setOutstandingTab(value)} sx={{mb:2}}><Tab id="receivable-tab" aria-controls="outstanding-panel" value="receivable" label={t.receivable}/><Tab id="payable-tab" aria-controls="outstanding-panel" value="payable" label={t.payable}/></Tabs><Box id="outstanding-panel" role="tabpanel" aria-labelledby={outstandingTab+"-tab"}>{outstandingTab==='payable'&&Array.isArray(data.payableRows)?payableTable(data.payableRows):outstandingTab==='receivable'&&Array.isArray(data.receivableRows)?receivableTable(data.receivableRows):outstanding(outstandingTab==='receivable'?data.receivables:data.payables)}</Box></>:details==='accounts'?<><Typography sx={{mb:2}}>{data.yesterday}</Typography>{!Array.isArray(data.yesterdayAccounts)&&<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{t.retry}</Button>}>{t.yesterdayUnavailable}</Alert>}<TableContainer><Table data-table-kind="summary" data-table-layout="wide" size="small" sx={{minWidth:850}}><Header labels={[t.account,t.currency,t.periodOpening,t.in,t.out,t.change,t.ending]}/><TableBody>{[...(data.yesterdayAccounts||[]),...(data.yesterdayTotals||[]).map(row=>({...row,id:row.currencyCode,name:t.sum,total:true}))].map(row=><TableRow key={row.id}><TableCell>{row.name}</TableCell><TableCell align="right">{row.currencyCode}</TableCell>{['beginningBalance','totalIn','totalOut','change','currentBalance'].map(field=><Money key={field} value={row[field]} code={row.currencyCode} bold={row.total||field==='currentBalance'}/>)}</TableRow>)}</TableBody></Table></TableContainer></>:detailItem?<><TableContainer sx={{mb:2}}><Table data-table-kind="summary" size="small"><Header labels={[({ko:'세부 업종',en:'Industry',vi:'Ngành chi tiết'}[languageCode]||'Industry'),details.direction==='IN'?t.in:t.out]}/><TableBody>{breakdown(detailItem.itemKey,details.direction).map(row=><TableRow key={row.itemKey}><TableCell>{name(row)}</TableCell><Money code={code} value={row[details.direction.toLowerCase()]}/></TableRow>)}</TableBody></Table></TableContainer><TableContainer><Table data-table-kind="summary" data-table-layout="wide" size="small" sx={{minWidth:850}}><Header labels={[t.date,t.account,t.party,t.item,t.purpose,t.currency,details.direction==='IN'?t.in:t.out]} numericFrom={5}/><TableBody>{detailItem.entries.filter(row=>row.direction===details.direction).map(row=><TableRow key={row.id+":"+(row.itemId||row.id)}><TableCell><Button size="small" onClick={()=>navigateToPath('/bank-ledger/edit/'+row.id)}>{row.date}</Button></TableCell><TableCell>{row.accountName}</TableCell><TableCell>{row.counterparty||'—'}</TableCell><TableCell>{row.code||t.uncoded}</TableCell><TableCell>{name(row)}</TableCell><TableCell align="right">{row.currencyCode}</TableCell><Money value={row.amount} code={row.currencyCode}/></TableRow>)}</TableBody></Table></TableContainer></>:<Typography>{t.empty}</Typography>)}</DialogContent><DialogActions><Button onClick={()=>setDetails(null)}>{t.close}</Button></DialogActions></Dialog>
 {ledgerAccount&&<AccountLedgerDialog key={orgId+":"+ledgerAccount.id+":"+data.historyStart+":"+data.asOf} orgId={orgId} account={ledgerAccount} start={data.historyStart} end={data.asOf} languageCode={languageCode} onClose={()=>setLedgerAccount(null)}/> }
 </AppPageContainer>;
}
