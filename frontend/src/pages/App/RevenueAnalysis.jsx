import ReferenceExchangeRateInfo from '../../components/ReferenceExchangeRateInfo';
import {explainUserNotice} from '../../utils/userNotice';
import {TableActionsCell,TableActionsHeader} from '../../components/TableActions';
import VolumeInput from '../../components/VolumeInput';
import GlobalNotice from "../../components/AppNotice";
import {HOLIDAY_UPDATED_EVENT} from '../../utils/holidayApi';
import AnalysisNumberField from '../../components/AnalysisNumberField';
import RevenueCostInputs from '../../components/RevenueCostInputs';
import RevenuePackagingInputs from '../../components/RevenuePackagingInputs';
import {revenueCostsText} from '../../constants/revenueCosts';
import ActionNotice from '../../components/ActionNotice';
import {packagingText} from '../../constants/packaging';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,Chip,CircularProgress,Collapse,Drawer,MenuItem,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import AppPageContainer from '../../components/AppPageContainer';
import PageContentStack from '../../components/PageContentStack';
import SaveButton from '../../components/SaveButton';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {formatCurrency} from '../../utils/currencyFormat';
import {subscribeWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import {profitScenarioText} from '../../constants/profitScenario';
import {orderProfitText} from '../../constants/orderProfit';
import {revenueUxText} from '../../constants/revenueUx';
import {revenueSelectionText} from '../../constants/revenueSelection';
import {revenueFlowText} from '../../constants/revenueFlow';
import RevenueTargetPicker from '../../components/RevenueTargetPicker';
import {companyPayroll,PAYROLL_KEYS,regularOrderCrew,orderCostDefaults,orderStyleRecordId,orderStyleProfit,orderProfitTotals,orderCommonPurchase} from '../../utils/orderProfit.mjs';

const Grid=({children})=><Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:2}}>{children}</Box>;
const Card=({title,children,actions})=><Paper variant="outlined" sx={{p:{xs:2,md:2.5},minWidth:0}}><Stack spacing={2}><Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}><Typography variant="h6">{title}</Typography>{actions}</Stack>{children}</Stack></Paper>;
const monetary=[...PAYROLL_KEYS,'baseMonthly','allowanceMonthly','supportMonthly','rentMonthly','productionPay','officeMonthly','factoryOtherMonthly','otherUnitCost','polyPrice','boxPrice'];
const monthNow=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).slice(0,7);
export default function RevenueAnalysis(){const {activeOrgId}=useAuth();return <OrderAnalysis key={activeOrgId} orgId={activeOrgId}/>;}
function OrderAnalysis({orgId}){
 const {languageCode}=useLanguage(),{navigateToPath}=useAppActions(),t=orderProfitText[languageCode]||orderProfitText.en,p=profitScenarioText[languageCode]||profitScenarioText.en,u=revenueUxText[languageCode]||revenueUxText.en;
 const pk=packagingText[languageCode]||packagingText.en;
 const f=revenueFlowText[languageCode]||revenueFlowText.en,c=revenueCostsText[languageCode]||revenueCostsText.en;
 const flowSnapshot=useRef(null);
 const s=revenueSelectionText[languageCode]||revenueSelectionText.en;
 const [crewEdited,setCrewEdited]=useState(false);
 const [mode,setMode]=useState('ORDER'),[standalone,setStandalone]=useState(null),[pickerOpen,setPickerOpen]=useState(false);
 const [catalog,setCatalog]=useState({orders:[]}),[orderId,setOrderId]=useState(null),[report,setReport]=useState(null),[config,setConfig]=useState(null),[initial,setInitial]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[reload,setReload]=useState(0),[sourceReload,setSourceReload]=useState(0);
 const [detail,setDetail]=useState(null),[fx,setFx]=useState(null),[costOpen,setCostOpen]=useState(false);
 const [month,setMonth]=useState(monthNow),[labor,setLabor]=useState(null),[laborBusy,setLaborBusy]=useState(false),[laborError,setLaborError]=useState(false);
 const [noticeLaborErrorCause,setNoticeLaborErrorCause]=useState(null);
 const live=useRef(true),lock=useRef(false),dirtyRef=useRef(false);
 dirtyRef.current=Boolean(config&&JSON.stringify(config)!==initial);useUnsavedChanges(dirtyRef.current);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{if(Number(event?.orgId)===Number(orgId)&&event.topics?.some(topic=>['orders','styles','issued-invoices','expense-requests','expense-approvals','bank-ledger','salary-system-settings','employees','category-packaging'].includes(topic)))setSourceReload(value=>value+1);}),[orgId]);
 useEffect(()=>{
  let alive=true;setLoading(true);setError('');
  Promise.all([requestJSON('/revenue-analysis/catalog'+buildQueryString({orgId}),{skipCache:true}),requestJSON('/revenue-analysis/scenarios'+buildQueryString({orgId}),{skipCache:true})]).then(([orders,settings])=>{
   if(!alive)return;setCatalog(orders);setOrderId(current=>orders.orders.some(row=>row.id===current)?current:orders.orders[0]?.id??null);
   if(!dirtyRef.current){const next={...settings,defaults:{...orderCostDefaults(),...settings.defaults,packWaste:0}};setConfig(next);setInitial(JSON.stringify(next));}
  }).catch((noticeFailure)=>{if(alive)setError(explainUserNotice(noticeFailure, t.error, languageCode));}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};
 },[orgId,reload,sourceReload]);
 useEffect(()=>{
  let alive=true;setReport(null);setDetail(null);if(mode==='ORDER'&&!orderId||mode==='STYLE'&&!standalone){setBusy(false);return;}setBusy(true);setError('');
  const request=mode==='ORDER'?requestJSON(`/revenue-analysis/orders/${orderId}`+buildQueryString({orgId}),{skipCache:true}):requestJSON('/revenue-analysis/style-analysis'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({styleId:standalone.style.id,quantity:standalone.quantity,gender:standalone.gender})});
  request.then(value=>{if(alive)setReport(value);}).catch((noticeFailure)=>{if(alive)setError(explainUserNotice(noticeFailure, t.error, languageCode));}).finally(()=>{if(alive)setBusy(false);});return()=>{alive=false;};
 },[orgId,orderId,mode,standalone,reload,sourceReload]);
 useEffect(()=>{let alive=true;requestJSON('/revenue-analysis/exchange-rates'+buildQueryString({orgId}),{skipCache:true}).then(value=>{if(alive)setFx(value);}).catch(()=>{if(alive)setFx(null);});return()=>{alive=false;};},[orgId,reload]);
 useEffect(()=>{let alive=true;setLabor(null);setLaborBusy(true);(setNoticeLaborErrorCause(null), setLaborError(false));requestJSON('/revenue-analysis/labor-basis'+buildQueryString({orgId,month}),{skipCache:true}).then(value=>{if(alive)setLabor(value);}).catch((noticeFailure)=>{if(alive)(setNoticeLaborErrorCause(noticeFailure), setLaborError(true));}).finally(()=>{if(alive)setLaborBusy(false);});return()=>{alive=false;};},[orgId,month,reload,sourceReload]);
 const configuredDefaults=config?.defaults||orderCostDefaults(),currency=configuredDefaults.currency,rates={...fx?.rates,USD:'1'};
 const assignedFactory=report?.order.factoryIds?.length===1?report.order.factoryIds[0]:null;
 const basis=labor?.factories.find(row=>row.id===Number(configuredDefaults.factoryId))||labor?.factories.find(row=>row.id===assignedFactory)||labor?.factories.find(row=>row.directCount>0)||null;
 const defaults={...configuredDefaults,workdays:basis?.calendar?.regularWorkdays??'',hoursDay:basis?.calendar?basis.calendar.standardWorkMinutes/60:configuredDefaults.hoursDay};
 useEffect(()=>{const refresh=event=>{if(Number(event.detail?.orgId)===Number(orgId))setSourceReload(value=>value+1);};window.addEventListener(HOLIDAY_UPDATED_EVENT,refresh);return()=>window.removeEventListener(HOLIDAY_UPDATED_EVENT,refresh);},[orgId]);
 const analysisOrderId=mode==='ORDER'?orderId:null;
 const override=styleId=>config?.scenarios.find(row=>row.id===orderStyleRecordId(analysisOrderId,styleId))?.inputs||{};
 const autoCrew=regularOrderCrew(report?.styles,defaults,override);
 useEffect(()=>{if(!pickerOpen||crewEdited||!config||busy)return;setConfig(current=>({...current,defaults:{...current.defaults,laborSource:'AUTO',workers:autoCrew??''}}));},[pickerOpen,crewEdited,autoCrew,busy]);
 const payroll=companyPayroll(labor?.company,currency,rates,defaults),rawPayroll=companyPayroll(labor?.company,currency,rates);
 const payLabels=[s.officePay,s.productionFixedPay,s.variableBasePay,s.variableAllowancePay,s.variableProductionPay];
 const selectTarget=value=>{const changed=value.mode!==mode||(value.mode==='ORDER'?value.orderId!==orderId:value.style.id!==standalone?.style.id||value.quantity!==standalone?.quantity||value.gender!==standalone?.gender);if(!changed)return;setCrewEdited(false);setMode(value.mode);if(value.mode==='ORDER')setOrderId(value.orderId);else setStandalone(value);};
 const rows=(report?.styles||[]).map(style=>({...style,result:orderStyleProfit(style,defaults,override(style.styleId),config?.stylePackaging?.[style.styleId],rates,laborBusy?null:{...basis,company:labor?.company})}));
 const commonPurchase=orderCommonPurchase(report?.styles||[],currency,rates,defaults),totals=orderProfitTotals(rows.map(row=>row.result),report?.order.missingStyle,commonPurchase.amount),selected=rows.find(row=>row.styleId===detail);
 const knownSalary=rows.reduce((sum,row)=>sum+row.result.labor,0),salaryComplete=rows.length>0&&rows.every(row=>row.result.laborComplete),salaryMissing=[...new Set(rows.flatMap(row=>row.result.laborMissing))];
 const salaryAvailable=rows.some(row=>['base','allowance','production','support'].some(key=>row.result.costs[key]!==null&&row.result.costs[key]>0))||salaryComplete;
 const money=(value,code=currency)=>value===null||value===undefined?'—':formatCurrency(value,{currencyCode:code,languageCode});
 const number=value=>value===null||value===undefined?'—':Number(value).toLocaleString('en-US',{maximumFractionDigits:2});
 const label=row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn']||row?.name||row?.code||'';
 const disabled=loading||saving||busy;
 const change=(key,value)=>{setSaved(false);setConfig(current=>({...current,defaults:{...current.defaults,[key]:value}}));};
 const changeStyle=(style,key,value)=>{setSaved(false);const id=orderStyleRecordId(analysisOrderId,style.styleId);setConfig(current=>{const previous=current.scenarios.find(row=>row.id===id);return {...current,scenarios:[{id,name:`${report.order.orderNumber} · ${style.styleCode}`,orderId:analysisOrderId,styleId:style.styleId,inputs:{...previous?.inputs,currency,[key]:value}},...current.scenarios.filter(row=>row.id!==id)]};});};
 const persist=async(next=config)=>{
  if(lock.current||!next)return;lock.current=true;setSaving(true);setSaved(false);setError('');
  try{const value=await requestJSON('/revenue-analysis/scenarios'+buildQueryString({orgId}),{method:'PUT',body:JSON.stringify(next)});if(live.current){setConfig(value);setInitial(JSON.stringify(value));setSaved(true);}}
  catch(failure){if(live.current)setError(explainUserNotice(failure, failure.message==='PROFIT_SETTINGS_CHANGED'?t.changed:t.saveError, languageCode));}finally{lock.current=false;if(live.current)setSaving(false);}
 };
 const field=(key,value=defaults[key],onChange=next=>change(key,next))=>['packedCbmPerPiece','boxCbm'].includes(key)?<VolumeInput key={key} name={key} label={pk[key]||pk.boxVolume} value={value} formula={defaults[key+'Formula']||''} languageCode={languageCode} disabled={disabled||!config} onChange={({cbm,cbmFormula})=>{onChange(cbm);change(key+'Formula',cbmFormula);}}/>:<AnalysisNumberField key={key} fullWidth size="small" label={key==='atSeconds'?'AT ('+c.seconds+')':c[({officeMonthly:'office',factoryOtherMonthly:'factory',otherUnitCost:'other',rentMonthly:'rent'})[key]]||pk[key]||payLabels[PAYROLL_KEYS.indexOf(key)]||t[key]||p[key]} value={value??''} disabled={disabled||!config||key==='atSeconds'} precision={key==='packedCbmPerPiece'?6:2} onValueChange={onChange} inputProps={{'data-analysis-input':key}} currencyCode={monetary.includes(key)?currency:undefined}/>;
 const eligibleCostIds=new Set((report?.styles||[]).flatMap(row=>mode==='STYLE'?(row.sources.estimatedPurchases||[]).flatMap(group=>(group.sources||[]).map(part=>part.id)):row.sources.costs.filter(cost=>cost.exact||cost.withinOrder).map(cost=>cost.id)));
 const allCosts=[...new Map((report?.styles||[]).flatMap(row=>row.sources.costs).filter(row=>eligibleCostIds.has(row.id)).map(row=>[row.id,row])).values()];
 const openSettings=()=>{flowSnapshot.current={config,month,mode,orderId,standalone};setCrewEdited(false);setDetail(null);setPickerOpen(true);};
 const cancelFlow=()=>{if(flowSnapshot.current){setConfig(flowSnapshot.current.config);setMonth(flowSnapshot.current.month);setMode(flowSnapshot.current.mode);setOrderId(flowSnapshot.current.orderId);setStandalone(flowSnapshot.current.standalone);}setPickerOpen(false);};
 const drawerSx={width:{xs:'100vw',sm:540},maxWidth:'100vw',boxSizing:'border-box',p:2.5};
 return <AppPageContainer showWorkspaceViews title={t.title} titleActions={<Stack direction="row" spacing={1}><Button disabled={disabled} onClick={()=>setReload(value=>value+1)}>{t.refresh}</Button><SaveButton disabled={disabled||!config} loading={saving} onClick={()=>persist()}>{t.save}</SaveButton></Stack>}><PageContentStack>
 <ReferenceExchangeRateInfo snapshot={fx} languageCode={languageCode}/>
  {error&&<Alert severity="error">{error}</Alert>}{saved&&<ActionNotice severity="success">{t.saved}</ActionNotice>}
  <Card title={f.input} actions={<Button variant="contained" disabled={disabled} onClick={openSettings}>{f.edit}</Button>}>

   <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap"><Chip label={report?.order.orderNumber||t.select}/><Chip variant="outlined" label={defaults.basis}/><Chip variant="outlined" label={p.productivity+': '+defaults.productivity+'%'}/><Chip variant="outlined" label={p.workers+': '+number(defaults.workers)}/><Chip variant="outlined" label={u.month+': '+month}/></Stack>
  </Card><Typography variant="h6">{f.result}</Typography>
  {(loading||busy)&&<CircularProgress size={24}/>}
  {report&&<>
   <Box sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',lg:'repeat(4,minmax(0,1fr))'},gap:1.5}}>
    {[['sales',t.sales,totals.revenue],['purchase',mode==='STYLE'?s.estimatePurchase:t.purchase,totals.purchase],['salary',u.salary,salaryAvailable?knownSalary:null],['profit',t.profit,totals.profit]].map(([key,title,value])=><Paper key={key} variant="outlined" sx={{p:2,minWidth:0}}><Typography variant="caption" color="text.secondary">{title} · {currency}</Typography><Typography variant="h6" align="right" fontWeight={700} sx={{overflowWrap:'anywhere'}} data-order-metric={key} color={key==='profit'&&value!==null?(value<0?'error.main':'success.main'):undefined}>{money(value)}</Typography>{key==='salary'&&<Typography variant="caption" color={salaryComplete?'text.secondary':'warning.main'}>{laborBusy?'…':salaryComplete?u.complete:salaryAvailable?u.partial:u.salaryMissing}</Typography>}{key==='profit'&&<Typography variant="caption">{u.totalCost}: {money(totals.total)}</Typography>}</Paper>)}
   </Box>
   {labor?.company&&<Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}><Chip size="small" label={`${s.allEmployees}: ${labor.company.employeeCount} ${s.people}`}/>{[['GENERAL',s.office],['OUTPUT_FIXED',s.productionFixed],['OUTPUT',s.productionVariable]].map(([key,title])=><Chip key={key} size="small" variant="outlined" label={`${title} ${labor.company.counts[key]} ${s.people}`}/>)}{labor.company.excludedCount>0&&<Chip size="small" label={`${s.excluded}: ${labor.company.excludedCount}`}/>}</Stack>}
   {!salaryComplete&&!laborBusy&&<Alert severity="warning" action={<Button onClick={openSettings}>{u.fill}</Button>}>{u.salaryMissing}: {salaryMissing.map(key=>p[key]||key).join(' · ')}{labor?.company?.unresolvedCount>0?` · ${s.unresolved}: ${labor.company.unresolvedCount} ${s.people}`:!basis?' · '+u.noSource:''}</Alert>}
   <Card title={u.overview} actions={<Chip size="small" variant="outlined" label={`${number(totals.days)} ${u.days}`}/>}>
    <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={1}><Typography variant="caption" color="text.secondary">{t.currency}: {currency} · {defaults.laborSource!=='MANUAL'&&labor?.company?f.monthlyPayroll:u.manual}</Typography><Typography variant="caption" color="text.secondary">{report.order.priceSource==='ISSUED_INVOICE'?t.invoicePrice:t.currentPrice}</Typography></Stack>
    <TableContainer><Table data-table-kind="summary" size="small" sx={{minWidth:1000}}><TableHead><TableRow>{[t.style,t.sales,t.purchase,t.days,u.salary,c.operations,c.packaging,t.profit,t.detail].map((header,index)=><TableCell key={index} align={index===0||index===8?'left':'right'} sx={{whiteSpace:'nowrap'}}>{header}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(style=>{const r=style.result;return <TableRow key={style.styleId} data-style-id={style.styleId} hover><TableCell><Typography fontWeight={600} variant="body2">{style.styleCode}</Typography><Typography align="right" variant="caption" color="text.secondary">{number(style.quantity)} · {money(style.salePrice,style.currency)}</Typography></TableCell><TableCell align="right">{money(r.revenue)}</TableCell><TableCell align="right">{money(r.purchase)}</TableCell><TableCell align="right">{number(r.days)}<Typography variant="caption" display="block" color="text.secondary">{number(r.workloadHours)} {u.hours}</Typography></TableCell><TableCell align="right" data-style-salary={style.styleId}>{money(r.laborComplete||r.labor>0?r.labor:null)}{!r.laborComplete&&<Button size="small" onClick={openSettings}>{u.fill}</Button>}</TableCell><TableCell align="right">{money([r.costs.rent,r.costs.office,r.costs.factory].some(value=>value===null)?null:r.costs.rent+r.costs.office+r.costs.factory)}{r.costs.rent===null&&<GlobalNotice severity="warning">{u.rentMissing} {r.missing.map(key=>p[key]||t[key]||key).join(' ? ')}</GlobalNotice>}</TableCell><TableCell align="right">{money(r.costs.polyCost===null||r.costs.boxCost===null?null:r.costs.polyCost+r.costs.boxCost)}</TableCell><TableCell align="right" sx={{fontWeight:700,color:r.profit===null?undefined:r.profit<0?'error.main':'success.main'}}>{money(r.profit)}<Typography variant="caption" display="block">{r.margin===null?'—':number(r.margin)+'%'}</Typography></TableCell><TableActionsCell showOpen={false}><Button size="small" onClick={()=>setDetail(style.styleId)}>{t.detail}</Button></TableActionsCell></TableRow>;})}<TableRow data-profit-totals sx={{bgcolor:'action.hover','& td':{fontWeight:700}}}><TableCell>{s.totals}<Typography align="right" variant="caption" display="block">{number(report.order.quantity)}</Typography></TableCell><TableCell align="right">{money(totals.revenue)}</TableCell><TableCell align="right">{money(totals.purchase)}</TableCell><TableCell align="right">{number(totals.days)}</TableCell><TableCell align="right">{money(salaryAvailable?knownSalary:null)}</TableCell><TableCell align="right">{money(rows.every(row=>[row.result.costs.rent,row.result.costs.office,row.result.costs.factory].every(value=>value!==null))?rows.reduce((sum,row)=>sum+row.result.costs.rent+row.result.costs.office+row.result.costs.factory,0):null)}</TableCell><TableCell align="right">{money(rows.some(row=>row.result.costs.polyCost===null||row.result.costs.boxCost===null)?null:rows.reduce((sum,row)=>sum+row.result.costs.polyCost+row.result.costs.boxCost,0))}</TableCell><TableCell align="right">{money(totals.profit)}</TableCell><TableCell/></TableRow></TableBody></Table></TableContainer>
    <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={1}><Typography variant="body2">{t.period}: <strong data-order-metric="days">{number(totals.days)}</strong> {u.days}</Typography><Typography variant="caption" color="text.secondary">{t.sequential}</Typography></Stack>
    {commonPurchase.rows.length>0&&<Typography variant="body2">{t.commonPurchase}: {money(commonPurchase.amount)} · {t.commonNote}</Typography>}{report.order.missingStyle&&<Alert severity="warning">{t.missingStyle}</Alert>}
   </Card>
   <Button sx={{alignSelf:'flex-start'}} onClick={()=>setCostOpen(value=>!value)}>{u.costs} · {allCosts.length}</Button>
   <Collapse in={costOpen}><Card title={u.costs}><Typography variant="caption" color="text.secondary">{mode==='STYLE'?s.historyOnly:t.costNote}</Typography><TableContainer><Table data-table-kind="review" size="small" sx={{minWidth:700}}><TableHead><TableRow>{[p.status,p.date,p.reference,p.description,p.amount,t.source].map(header=><TableActionsHeader languageCode={languageCode} when={header===t.source} key={header}>{header}</TableActionsHeader>)}</TableRow></TableHead><TableBody>{allCosts.map(cost=>{const linked=rows.some(row=>row.sources.costs.some(item=>item.id===cost.id&&item.exact));return <TableRow key={cost.id}><TableCell>{!cost.approved?t.pending:cost.subtotal===null?t.pretaxMissing:linked?t.included:t.shared}</TableCell><TableCell>{cost.date}</TableCell><TableCell>{cost.reference}</TableCell><TableCell>{label(cost.code)||cost.description}</TableCell><TableCell align="right">{money(cost.subtotal??cost.amount,cost.currency)}</TableCell><TableActionsCell languageCode={languageCode} showOpen={false}>{cost.requestId&&<Button onClick={()=>navigateToPath(`/outsourcing-record/edit/request/${cost.requestId}`)}>{t.source}</Button>}</TableActionsCell></TableRow>;})}</TableBody></Table></TableContainer></Card></Collapse>
  </>}
  <Drawer anchor="right" open={Boolean(selected)} onClose={()=>setDetail(null)} slotProps={{paper:{sx:drawerSx}}}>{selected&&<Stack spacing={2}>
   <Stack direction="row" justifyContent="space-between"><Typography variant="h6">{selected.styleCode} · {t.detail}</Typography><Button onClick={()=>setDetail(null)}>{t.close}</Button></Stack>
   <Typography align="right">{number(selected.quantity)} · {money(selected.result.revenue)}</Typography>
   <Typography variant="subtitle2">{u.salaryBreakdown}</Typography>{(selected.result.laborBreakdown?[['officeFixed',s.officePay],['productionFixed',s.productionFixedPay],['variableBase',s.variableBasePay],['variableAllowance',s.variableAllowancePay],['variableProduction',s.variableProductionPay]]:[['base',u.base],['allowance',u.allowance],['production',u.production],['support',u.support]]).map(([key,title])=><Stack key={key} direction="row" justifyContent="space-between"><Typography variant="body2">{title}</Typography><Typography align="right" variant="body2">{money((selected.result.laborBreakdown||selected.result.costs)[key])}</Typography></Stack>)}
   {!selected.result.laborComplete&&<Alert severity="warning" action={<Button onClick={openSettings}>{u.fill}</Button>}>{u.missing}: {selected.result.laborMissing.map(key=>p[key]||key).join(' · ')}</Alert>}
   <Table data-table-kind="summary" size="small"><TableHead><TableRow><TableCell>{p.basis}</TableCell><TableCell align="right">{c.seconds}</TableCell></TableRow></TableHead><TableBody>{['ST','PT','AT'].map(key=><TableRow key={key}><TableCell>{key}</TableCell><TableCell align="right">{number(selected.sources.times?.[key])}</TableCell></TableRow>)}</TableBody></Table><Typography variant="caption" color="text.secondary">{p.internalTime}</Typography>
   <RevenuePackagingInputs rows={[selected]} {...{languageCode,defaults,change,changeStyle,field,money,number}} onSettings={()=>navigateToPath('/app-settings')}/>
   {!selected.result.ready&&<GlobalNotice severity="warning">{u.missing}: {selected.result.missing.map(key=>p[key]||t[key]||key).join(' · ')}</GlobalNotice>}
   <Typography variant="subtitle2">{p.averages}</Typography>{!selected.sources.averages.length&&<Typography variant="body2" color="text.secondary">{p.emptyAverage}</Typography>}{selected.sources.averages.map(avg=><Box key={avg.key}><Typography variant="body2">{label(avg.code)} · {avg.partner} · {label(avg.unit)} · {money(avg.unitPrice,avg.currency)}</Typography><Stack direction="row" spacing={1}>{[['polyPrice','usePoly'],['boxPrice','useBox']].map(([key,text])=><Button key={key} disabled={avg.currency!==currency||disabled} onClick={()=>changeStyle(selected,key,Number(avg.unitPrice.toFixed(4)))}>{p[text]}</Button>)}</Stack></Box>)}
  </Stack>}</Drawer>
  <RevenueTargetPicker open={pickerOpen} onClose={cancelFlow} onTargetChange={selectTarget} flowSteps={[
 <Stack spacing={2} key="production"><Typography color="text.secondary">{f.production}</Typography><TextField select id="order-profit-basis" size="small" label={p.basis} value={defaults.basis} onChange={event=>change('basis',event.target.value)}>{['ST','PT','AT'].map(value=><MenuItem key={value} value={value} disabled={value==='AT'&&(!rows.length||rows.some(row=>!(Number(row.sources.times?.AT)>0)))}>{value}</MenuItem>)}</TextField><Grid><TextField select id="profit-productivity" size="small" label={p.productivity} value={defaults.productivity} onChange={event=>change('productivity',event.target.value)}>{[100,110,120,130,150].map(value=><MenuItem key={value} value={value}>{value}%</MenuItem>)}</TextField>{field('workers',defaults.workers,value=>{setCrewEdited(true);change('workers',value);})}{['hoursDay','workdays'].map(key=><AnalysisNumberField key={key} label={p[key]} value={defaults[key]} onChange={()=>{}} InputProps={{readOnly:true}}/>)}{field('targetDays')}</Grid><Typography variant="caption" color="text.secondary">{f.crewFormula}</Typography>{busy&&<CircularProgress size={20}/>}<Typography variant="caption">{f.estimatedCrew}: {number(autoCrew)}</Typography>
 {rows.filter(row=>!row.sources.times?.[defaults.basis]).map(row=><Stack key={row.styleId} spacing={1}><Typography>{row.styleCode}</Typography>{defaults.basis==='AT'?<Alert severity="warning">{c.atMissing}</Alert>:field(defaults.basis==='PT'?'ptSeconds':'stSeconds',row.result.input[defaults.basis==='PT'?'ptSeconds':'stSeconds'],value=>changeStyle(row,defaults.basis==='PT'?'ptSeconds':'stSeconds',value))}</Stack>)}
 </Stack>,
 <Stack spacing={2} key="costs"><Typography variant="h6">{c.title}</Typography><Grid><TextField size="small" type="month" label={u.month} value={month} onChange={event=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value))setMonth(event.target.value);}} slotProps={{inputLabel:{shrink:true}}}/><TextField select label={u.currency} value={currency} onChange={event=>setConfig(current=>({...current,defaults:{...current.defaults,...Object.fromEntries(monetary.map(key=>[key,''])),currency:event.target.value}}))}>{['VND','USD','KRW'].map(value=><MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></Grid>{laborBusy&&<CircularProgress size={20}/>} {laborError&&<Alert cause={noticeLaborErrorCause} languageCode={languageCode} severity="warning">{u.salaryUnavailable}</Alert>}<RevenueCostInputs {...{languageCode,defaults,rawPayroll,payLabels,field,change,money,label}} costs={allCosts.filter(row=>row.approved&&row.subtotal!==null)}/></Stack>,
 <Stack spacing={2} key="packaging"><RevenuePackagingInputs {...{rows,languageCode,defaults,change,changeStyle,field,money,number}} onSettings={()=>navigateToPath('/app-settings')}/></Stack>
 ]} orders={catalog.orders} orderStyles={catalog.rows||[]} orgId={orgId} languageCode={languageCode} selection={mode==='ORDER'?{mode,orderId}:{...standalone,mode}} onSelect={value=>{selectTarget(value);setPickerOpen(false);setSaved(false);}}/>
 </PageContentStack></AppPageContainer>;
}
