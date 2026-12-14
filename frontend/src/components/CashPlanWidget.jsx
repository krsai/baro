import React,{useMemo} from 'react';
import {Box,Paper,Typography} from '@mui/material';
import AccountBalanceChart from './AccountBalanceChart';
import {buildCashPlan} from '../utils/cashPlan.mjs';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';

const labels={
 ko:{title:'자금 계획',opening:'현재 자금',incoming:'예정 입금',outgoing:'예정 출금',closing:'한 달 뒤 예상 잔액',minimum:'최소 잔액',deadline:'{date}까지 {amount} 확보 필요',peak:'최대 부족',safe:'등록된 일정상 자금 부족 없음',overdue:'예정일 경과',undated:'예정일 미정',excluded:'계획 미반영',balance:'예상 잔액',noSchedule:'입출금 예정일을 등록하면 자금 부족 시점을 확인할 수 있습니다.',unavailable:'자금 계획을 불러오지 못했습니다.'},
 en:{title:'Cash plan',opening:'Current funds',incoming:'Expected receipts',outgoing:'Expected payments',closing:'Balance in one month',minimum:'Lowest balance',deadline:'Secure {amount} by {date}',peak:'Peak shortfall',safe:'No shortage in registered schedules',overdue:'Overdue',undated:'Date not set',excluded:'Not forecast',balance:'Expected balance',noSchedule:'Add receipt and payment dates to identify funding deadlines.',unavailable:'Cash plan unavailable.'},
 vi:{title:'Kế hoạch dòng tiền',opening:'Tiền hiện có',incoming:'Dự kiến thu',outgoing:'Dự kiến chi',closing:'Số dư sau một tháng',minimum:'Số dư thấp nhất',deadline:'Cần có {amount} trước ngày {date}',peak:'Thiếu hụt lớn nhất',safe:'Không thiếu tiền theo lịch đã đăng ký',overdue:'Quá hạn',undated:'Chưa có ngày',excluded:'Chưa tính dự báo',balance:'Số dư dự kiến',noSchedule:'Thêm ngày dự kiến thu chi để xác định thời điểm cần vốn.',unavailable:'Không tải được kế hoạch dòng tiền.'},
};
const numberSx={fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'};
const isZero=value=>value!==null&&/^0(?:\.0+)?$/.test(String(value));

export default function CashPlanWidget({data,code,rates,languageCode}){
 const t=labels[languageCode]||labels.en,plan=useMemo(()=>buildCashPlan(data,code,rates),[data,code,rates]);
 const exceptions=plan?.exceptions.filter(row=>!isZero(row.incoming)||!isZero(row.outgoing))||[];
 const money=value=>formatLedgerMoney(value,code);
 return <Paper variant="outlined" data-testid="cash-plan-panel" sx={{minWidth:0,overflow:'hidden',height:'100%',display:'flex',flexDirection:'column',containerType:'inline-size'}}>
  <Box data-section-header sx={{px:1.5,py:1,minHeight:52,boxSizing:'border-box',display:'flex',alignItems:'center',flexShrink:0}}>
   <Typography variant="h6">{t.title}</Typography>
  </Box>
  {plan?<>
   <Box data-testid="cash-plan-summary" sx={{mx:1.5,display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',border:1,borderColor:'divider',borderRadius:1,overflow:'hidden','@container (max-width: 460px)':{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}}>
    {['opening','incoming','outgoing','closing'].map(key=><Box key={key} data-plan-metric={key} sx={{minWidth:0,px:1,py:1.25,display:'flex',flexDirection:'column',justifyContent:'space-between',gap:.25,bgcolor:key==='closing'?'action.selected':undefined}}>
     <Typography variant="caption" color="text.secondary" sx={{display:'block',lineHeight:1.4}}>{key==='incoming'?'+ ':key==='outgoing'?'− ':key==='closing'?'= ':''}{t[key]}</Typography>
     <Typography align="right" variant="body2" sx={{...numberSx,fontWeight:700,color:key==='closing'?(plan.closing?.startsWith('-')?'error.main':'primary.main'):'text.primary'}}>{money(plan[key])}</Typography>
    </Box>)}
   </Box>
   {plan.minimum&&plan.schedule.length>0&&<Box data-testid="cash-plan-chart-frame" sx={{px:1,pb:1,flex:1,minHeight:'var(--account-widget-chart-min,252px)',display:'flex',flexDirection:'column'}}>
    <Box sx={{flex:1,minHeight:'var(--account-widget-chart-min,244px)',minWidth:0}}><AccountBalanceChart fillHeight minHeight={0} showLatestTooltip={false} step points={plan.points} currencyCode={code} label={t.title} renderPointDetails={point=><>
     <Typography variant="caption" display="block">{t.incoming}: {money(point.incoming)}</Typography>
     <Typography variant="caption" display="block">{t.outgoing}: {money(point.outgoing)}</Typography>
     <Typography variant="caption" color="text.secondary" display="block">{t.balance}</Typography>
    </>}/></Box>
   </Box>}
   {exceptions.length>0&&<Box data-testid="cash-plan-exceptions" sx={{px:1.5,pb:1}}>{exceptions.map(row=><Typography key={row.kind} variant="caption" color="text.secondary" sx={{display:'block',...numberSx}}>{t[row.kind]} ({t.excluded}){['incoming','outgoing'].filter(key=>!isZero(row[key])).map(key=><React.Fragment key={key}> · {t[key]} {money(row[key])}</React.Fragment>)}</Typography>)}</Box>}
   <Box data-testid="cash-plan-risk" sx={{px:1.5,py:1.5,borderTop:1,borderColor:'divider',bgcolor:'action.hover',mt:'auto'}}>
    <Typography data-testid="cash-plan-funding-status" variant="body2" sx={{...numberSx,fontWeight:600,color:plan.firstShortfall?'error.main':'text.primary'}}>{!plan.minimum?t.unavailable:plan.firstShortfall?t.deadline.replace('{date}',plan.firstShortfall.date).replace('{amount}',money(plan.firstShortfall.balance.slice(1))):plan.schedule.length?t.safe:t.noSchedule}</Typography>
    {plan.minimum&&(plan.firstShortfall?(plan.firstShortfall.balance!==plan.minimum.balance&&<Typography variant="caption" color="text.secondary" sx={numberSx}>{t.peak} {money(plan.funding)} · {plan.minimum.date}</Typography>):<Typography variant="caption" color="text.secondary" sx={numberSx}>{t.minimum} {money(plan.minimum.balance)} · {plan.minimum.date}</Typography>)}
   </Box>
  </>:<Typography sx={{px:1.5,pb:1.5}}>{t.unavailable}</Typography>}
 </Paper>;
}
