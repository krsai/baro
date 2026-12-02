import React,{useMemo} from 'react';
import {Box,Paper,Typography,Table,TableHead,TableBody,TableRow,TableCell,TableContainer} from '@mui/material';
import AccountBalanceChart from './AccountBalanceChart';
import {buildCashPlan} from '../utils/cashPlan.mjs';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';

const labels={
 ko:{title:'자금 계획',opening:'현재 자금',incoming:'예정 입금',outgoing:'예정 출금',closing:'한 달 뒤 예상 잔액',minimum:'최소 잔액',funding:'필요 추가 자금',overdue:'예정일 경과',undated:'예정일 미정',excluded:'계획에 미반영',date:'예정일',balance:'예상 잔액',noSchedule:'이 기간에 예정일이 등록된 입출금이 없습니다.',note:'저장된 예정일 기준의 일말 예상 잔액 · 환산액은 참고용',unavailable:'자금 계획을 불러오지 못했습니다.'},
 en:{title:'Cash plan',opening:'Current funds',incoming:'Expected receipts',outgoing:'Expected payments',closing:'Balance in one month',minimum:'Lowest balance',funding:'Additional funds needed',overdue:'Overdue',undated:'Date not set',excluded:'Excluded from forecast',date:'Scheduled date',balance:'Expected balance',noSchedule:'No dated receipts or payments in this period.',note:'End-of-day estimates based on saved dates · FX conversion is indicative',unavailable:'Cash plan unavailable.'},
 vi:{title:'Kế hoạch dòng tiền',opening:'Tiền hiện có',incoming:'Dự kiến thu',outgoing:'Dự kiến chi',closing:'Số dư sau một tháng',minimum:'Số dư thấp nhất',funding:'Vốn cần bổ sung',overdue:'Quá hạn',undated:'Chưa có ngày',excluded:'Chưa tính vào dự báo',date:'Ngày dự kiến',balance:'Số dư dự kiến',noSchedule:'Chưa có khoản thu hoặc chi có ngày dự kiến trong kỳ.',note:'Số dư cuối ngày theo ngày đã lưu · Quy đổi chỉ để tham khảo',unavailable:'Không tải được kế hoạch dòng tiền.'},
};
const numberSx={fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'};
const isZero=value=>value!==null&&/^0(?:\.0+)?$/.test(String(value));

export default function CashPlanWidget({data,code,rates,languageCode}){
 const t=labels[languageCode]||labels.en,plan=useMemo(()=>buildCashPlan(data,code,rates),[data,code,rates]);
 const exceptions=plan?.exceptions.filter(row=>!isZero(row.incoming)||!isZero(row.outgoing))||[];
 const money=value=>formatLedgerMoney(value,code);
 return <Paper variant="outlined" data-testid="cash-plan-panel" sx={{minWidth:0,overflow:'hidden',alignSelf:'start',containerType:'inline-size'}}>
  <Box sx={{px:1.5,pt:1.5,pb:1,display:'flex',justifyContent:'space-between',alignItems:'baseline',gap:1,flexWrap:'wrap'}}>
   <Typography variant="h6">{t.title}</Typography>
   <Typography variant="caption" color="text.secondary">{plan?plan.start+' ~ '+plan.end:''} / {code}</Typography>
  </Box>
  {plan?<>
   <Box data-testid="cash-plan-summary" sx={{mx:1.5,display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',border:1,borderColor:'divider',borderRadius:1,overflow:'hidden','@container (max-width: 460px)':{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}}>
    {['opening','incoming','outgoing','closing'].map(key=><Box key={key} data-plan-metric={key} sx={{minWidth:0,px:1,py:.75,display:'flex',flexDirection:'column',justifyContent:'space-between',gap:.25,bgcolor:key==='closing'?'action.selected':undefined}}>
     <Typography variant="caption" color="text.secondary" sx={{display:'block',lineHeight:1.4}}>{key==='incoming'?'+ ':key==='outgoing'?'− ':key==='closing'?'= ':''}{t[key]}</Typography>
     <Typography variant="body2" sx={{...numberSx,fontWeight:700,color:key==='closing'?(plan.closing?.startsWith('-')?'error.main':'primary.main'):'text.primary'}}>{money(plan[key])}</Typography>
    </Box>)}
   </Box>
   <Box data-testid="cash-plan-risk" sx={{px:1.5,pt:1,display:'flex',justifyContent:'space-between',gap:1,flexWrap:'wrap'}}>
    <Typography variant="caption" sx={numberSx}><Box component="span" sx={{color:'text.secondary'}}>{t.minimum} </Box><Box component="strong" sx={{color:plan.minimum?.balance.startsWith('-')?'error.main':undefined}}>{money(plan.minimum?.balance)}</Box>{plan.minimum&&<Box component="span" sx={{color:'text.secondary'}}> · {plan.minimum.date.slice(5)}</Box>}</Typography>
    <Typography variant="caption" sx={{...numberSx,color:plan.funding!==null&&!isZero(plan.funding)?'error.main':'text.secondary'}}>{t.funding} <Box component="strong">{money(plan.funding)}</Box></Typography>
   </Box>
   {plan.schedule.length>0&&<Box data-testid="cash-plan-chart-frame" sx={{px:1,pt:.25,pb:.5}}>
    <Box sx={{height:150,minWidth:0}}>{plan.minimum?<AccountBalanceChart fillHeight minHeight={120} showLatestTooltip={false} step points={plan.points} currencyCode={code} label={t.title} renderPointDetails={point=><>
     <Typography variant="caption" display="block">{t.incoming}: {money(point.incoming)}</Typography>
     <Typography variant="caption" display="block">{t.outgoing}: {money(point.outgoing)}</Typography>
     <Typography variant="caption" color="text.secondary" display="block">{t.balance}</Typography>
    </>}/>:<Typography color="text.secondary" sx={{p:1}}>{t.unavailable}</Typography>}</Box>
   </Box>}
   {plan.schedule.length>0?<TableContainer data-testid="cash-plan-schedule" tabIndex={0} role="region" aria-label={t.title+' / '+t.date} sx={{maxHeight:130,borderTop:1,borderColor:'divider'}}>
    <Table stickyHeader size="small" data-table-kind="summary" sx={{'& th,& td':{px:1,py:.5,whiteSpace:'normal',overflowWrap:'anywhere',fontVariantNumeric:'tabular-nums'},'& th':{fontSize:'0.75rem'},'& td':{fontSize:'0.8rem'}}}>
     <TableHead><TableRow><TableCell>{t.date}</TableCell><TableCell align="right">{t.incoming}</TableCell><TableCell align="right">{t.outgoing}</TableCell><TableCell align="right">{t.balance}</TableCell></TableRow></TableHead>
     <TableBody>{plan.schedule.map(row=><TableRow key={row.date}><TableCell sx={{whiteSpace:'nowrap !important'}} title={row.references.join(', ')}>{row.date.slice(5)}</TableCell><TableCell align="right">{isZero(row.incoming)?'—':money(row.incoming)}</TableCell><TableCell align="right">{isZero(row.outgoing)?'—':money(row.outgoing)}</TableCell><TableCell align="right" sx={{fontWeight:600,color:row.balance?.startsWith('-')?'error.main':undefined}}>{money(row.balance)}</TableCell></TableRow>)}</TableBody>
    </Table>
   </TableContainer>:<Typography data-testid="cash-plan-empty" variant="caption" color="text.secondary" sx={{display:'block',px:1.5,py:1}}>{t.noSchedule}</Typography>}
   {exceptions.length>0&&<Box data-testid="cash-plan-exceptions" sx={{px:1.5,py:.75,borderTop:1,borderColor:'divider',bgcolor:'action.hover'}}>
    <Typography variant="caption" color="text.secondary" sx={{display:'block',mb:.25}}>{t.excluded}</Typography>
    <Box sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr) repeat(2,minmax(0,1.3fr))',gap:.5,alignItems:'baseline','@container (max-width: 460px)':{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}}>
     <Typography variant="caption" sx={{color:'text.secondary',textAlign:'right',gridColumn:2,'@container (max-width: 460px)':{display:'none'}}}>{t.incoming}</Typography><Typography variant="caption" sx={{color:'text.secondary',textAlign:'right','@container (max-width: 460px)':{display:'none'}}}>{t.outgoing}</Typography>
     {exceptions.map(row=><React.Fragment key={row.kind}><Typography variant="caption" sx={{'@container (max-width: 460px)':{gridColumn:'1 / -1'}}}>{t[row.kind]}</Typography>{['incoming','outgoing'].map(key=><Typography key={key} variant="caption" sx={{...numberSx,textAlign:'right',fontWeight:600}}><Box component="span" sx={{display:'none',fontWeight:400,color:'text.secondary','@container (max-width: 460px)':{display:'inline'}}}>{t[key]} </Box>{money(row[key])}</Typography>)}</React.Fragment>)}
    </Box>
   </Box>}
   <Typography variant="caption" color="text.secondary" sx={{display:'block',px:1.5,py:.75,fontSize:'0.7rem'}}>{t.note}</Typography>
  </>:<Typography sx={{px:1.5,pb:1.5}}>{t.unavailable}</Typography>}
 </Paper>;
}
