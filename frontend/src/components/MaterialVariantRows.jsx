import {bundleSpecLabel,materialConversionText} from '../constants/materialConversion';
import React from 'react';
import {Box,Button,DialogActions,DialogContent,DialogTitle,IconButton,Table,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import {RecordInteractionScope,RecordRow,RecordOpenButton} from './RecordInteraction';
import TableStatusRow from './TableStatusRow';
import AppDialog from './AppDialog';
import DeleteActionButton from './DeleteActionButton';
import {materialVariantManagementText} from '../constants/materialVariantManagement';
import {materialRepresentativeUnitText,materialUnitLabel,materialItemName,materialItemText} from '../constants/materialItems';
import {isWindingUnit,windingSpecLabel} from '../utils/materialWinding.mjs';
import {materialWindingText} from '../constants/materialWinding';
export const materialVariantOwner=(row,language)=>materialItemName(row.attributes?.owner,language)||row.attributes?.owner?.name||'';
export const materialVariantType=(row,language)=>[materialItemName(row.attributes?.type,language),['length','width','height'].map(axis=>row.attributes?.dimensions?.[axis]).filter(Boolean).join(' × ')].filter(Boolean).join(' · ');
export const materialVariantSearch=row=>[row.attributes?.owner?.name,...['owner','type','color'].flatMap(key=>['nameEn','nameKo','nameVi','code'].map(field=>row.attributes?.[key]?.[field])),...Object.values(row.attributes?.dimensions||{}),windingSpecLabel(row.attributes),bundleSpecLabel(row.attributes)].filter(Boolean).join(' ').toLocaleLowerCase();
const purchaseLabels={
 ko:'평균 구매 단가(부가세 포함)',
 en:'Avg. purchase price (incl. VAT)',
 vi:'Đơn giá mua TB (gồm VAT)'
};
const stockLabels={ko:'현 재고',en:'On hand',vi:'Tồn kho'};
function StockQuantity({row,lang}){
 if(!row.stockBalances)return '—';
 if(!row.stockBalances.length)return '0';
 return row.stockBalances.map(({quantity,unit},index)=>{
  const [whole,fraction='']=String(quantity).split('.');
  const digits=fraction.replace(/0+$/,'');
  const value=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(digits?'.'+digits:'');
  return <Box key={index} sx={{color:whole.startsWith('-')?'error.main':undefined,overflowWrap:'anywhere'}}>
   {value}{unit.id!==row.reportingUnit?.id?' '+(materialItemName(unit,lang)||unit.code):''}
  </Box>;
 });
}
const priceText=(price,currency,lang)=>Number(price).toLocaleString(lang,{maximumFractionDigits:['VND','KRW'].includes(currency)?0:4});
const chartCopy={
 ko:['구매 단가 변동','구매 이력이 없습니다.','일별 가중평균 · 부가세 포함','닫기'],
 en:['Purchase price trend','No purchase history.','Daily weighted average · VAT included','Close'],
 vi:['Biến động giá mua','Chưa có lịch sử mua hàng.','Bình quân gia quyền theo ngày · Gồm VAT','Đóng']
};
function PurchaseCurve({series,lang}){
 const {currency,unit,suppliers=[]}=series;
 const [supplierId,setSupplierId]=React.useState('all');
 const active=suppliers.find(s=>s.id===supplierId)??series;
 const history=active.history;
 const [heading,all,unknown]=({
  ko:['구매처별 평균 단가','전체','구매처 미확인'],
  vi:['Đơn giá trung bình theo nhà cung cấp','Tất cả','Chưa rõ nhà cung cấp'],
  en:['Average price by supplier','All','Unknown supplier']
 })[lang]||['Average price by supplier','All','Unknown supplier'];
 const label=currency+' / '+materialItemName(unit,lang);
 const values=history.map(p=>Number(p.price)),dates=history.map(p=>Date.parse(p.date));
 const min=Math.min(...values),max=Math.max(...values),span=dates.at(-1)-dates[0];
 const points=history.map((p,i)=>({
  x:span?100+466*(dates[i]-dates[0])/span:333,
  y:max===min?80:135-110*(values[i]-min)/(max-min),
  title:p.date+' · '+priceText(p.price,currency,lang)+' '+label
 }));
 return <Box sx={{mt:2}}>
  <Typography fontWeight={600}>{label}</Typography>
  {suppliers.length>0&&<Box role="group" aria-label={heading} sx={{my:1}}>
   <Typography variant="body2" color="text.secondary">{heading}</Typography>
   {[series,...suppliers].map(s=><Button key={s===series?'all':String(s.id)} fullWidth size="small"
    aria-pressed={active===s} onClick={()=>setSupplierId(s===series?'all':s.id)}
    sx={{justifyContent:'space-between',gap:1,textAlign:'left',textTransform:'none',bgcolor:active===s?'action.selected':undefined}}>
    <Box component="span" sx={{overflowWrap:'anywhere'}}>{s===series?all:materialItemName(s,lang)||unknown}</Box>
    <strong style={{whiteSpace:'nowrap'}}>{priceText(s.price,currency,lang)} {currency}</strong>
   </Button>)}
  </Box>}
  <Box component="svg" role="img" aria-label={label} viewBox="0 0 600 175" sx={{width:'100%',minWidth:420,color:'text.secondary',fontSize:12}}>
   {(min===max?[80]:[25,135]).map(y=><g key={y}>
    <line x1="95" x2="575" y1={y} y2={y} stroke="currentColor" opacity=".25"/>
    <text x="88" y={y+4} textAnchor="end" fill="currentColor">{priceText(y===25?max:min,currency,lang)}</text>
   </g>)}
   <Box component="g" sx={{color:'primary.main'}}>
    <polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={points.map(p=>p.x+','+p.y).join(' ')}/>
    {points.map(p=><circle key={p.title} cx={p.x} cy={p.y} r={4} fill="currentColor"><title>{p.title}</title></circle>)}
   </Box>
   <text x={points[0].x} y="163" textAnchor={span?'start':'middle'} fill="currentColor">{history[0].date}</text>
   {!!span&&<text x="566" y="163" textAnchor="end" fill="currentColor">{history.at(-1).date}</text>}
  </Box>
  <Box sx={{maxHeight:120,overflow:'auto',fontVariantNumeric:'tabular-nums'}}>
   {[...history].reverse().map(p=><Box key={p.date} sx={{display:'flex',justifyContent:'space-between',py:.5,borderBottom:1,borderColor:'divider'}}>{p.date}<strong>{priceText(p.price,currency,lang)} {currency}</strong></Box>)}
  </Box>
 </Box>;
}
export default function MaterialVariantRows({rows,showPurchasePrices=false,languageCode,onEdit,onDelete,onPick,disabled,showCode=false,showName=false,loading=false,error=false,onRetry,editingId,renderEditor,showUnitCategories=false,showRepresentativeUnit=false}){
 const t=materialItemText[languageCode]||materialItemText.en,m=materialVariantManagementText[languageCode]||materialVariantManagementText.en;
 const hasBundle=rows.some(row=>row.attributes?.bundle);
 const hasWinding=rows.some(row=>row.attributes?.winding||row.attributes?.bundle||isWindingUnit(row.unit));
 const [chartId,setChartId]=React.useState(null);
 const graph=showPurchasePrices&&!onPick;
 const selected=graph&&rows.find(r=>r.id===chartId);
 const series=selected?.purchasePrices?.filter(s=>s.history?.length)||[];
 const labels=chartCopy[languageCode]||chartCopy.en;
 const showStock=showPurchasePrices&&rows.some(row=>Array.isArray(row.stockBalances));
 const interactive=Boolean(graph||onEdit||onPick),columns=(showCode?1:0)+(showName||showCode?1:0)+5+(showPurchasePrices?1:0)+(showStock?1:0)+(hasWinding?1:0);
 return <TableContainer sx={{minHeight:0,overflow:'auto',border:1,borderColor:'divider',borderRadius:1}}><Table data-table-kind="records" data-table-layout="fixed" size="small" stickyHeader sx={{width:'100%',tableLayout:'fixed',minWidth:showPurchasePrices?780:showCode?820:showName?720:580}} aria-label={t.items}>
  <TableHead><TableRow>{[...(showCode?[t.code]:[]),...(showName||showCode?[t.name]:[]),t.owner,t.type,t.color,showRepresentativeUnit?(materialRepresentativeUnitText[languageCode]||materialRepresentativeUnitText.en):t.unit,...(hasWinding?[hasBundle?(materialConversionText[languageCode]||materialConversionText.en).spec:(materialWindingText[languageCode]||materialWindingText.en).spec]:[])].map(label=><TableCell key={label} sx={showPurchasePrices&&label===t.type?{width:'23%'}:undefined}>{label}</TableCell>)}{showStock&&<TableCell align="right" sx={{width:100}}>{stockLabels[languageCode]||stockLabels.en}</TableCell>}{showPurchasePrices&&<TableCell align="right" sx={{width:196,whiteSpace:'normal'}}>{purchaseLabels[languageCode]||purchaseLabels.en}</TableCell>}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead>
  <RecordInteractionScope>{!loading&&!error&&rows.map(row=><React.Fragment key={row.id}><RecordRow recordKey={row.id} disabled={disabled} openPresentation={graph?'modal':'inline'} openLabel={graph?labels[0]:onPick?t.select:m.edit} onOpen={interactive?()=>graph?setChartId(row.id):onPick?onPick(row):onEdit(row):undefined}>
   {showCode&&<TableCell>{row.base?.code}</TableCell>}{(showName||showCode)&&<TableCell>{materialItemName(row.base||row.baseSnapshot,languageCode)||'—'}</TableCell>}
   <TableCell>{materialVariantOwner(row,languageCode)||'—'}</TableCell><TableCell>{materialVariantType(row,languageCode)||'—'}</TableCell><TableCell>{[row.attributes?.color?.code,materialItemName(row.attributes?.color,languageCode)].filter(Boolean).join(' / ')||'—'}</TableCell><TableCell>{(showRepresentativeUnit?materialItemName(row.reportingUnit,languageCode):materialUnitLabel(row.unit,row.attributes,languageCode))||'—'}</TableCell>
   {hasWinding&&<TableCell>{(row.attributes?.bundle?bundleSpecLabel(row.attributes,languageCode):windingSpecLabel(row.attributes,materialItemName(row.unit,languageCode)||'cone'))||'—'}</TableCell>}
   {showStock&&<TableCell data-stock-quantity align="right" sx={{fontVariantNumeric:'tabular-nums',whiteSpace:'normal'}}><StockQuantity row={row} lang={languageCode}/></TableCell>}
   {showPurchasePrices&&<TableCell align="right" sx={{fontVariantNumeric:'tabular-nums',whiteSpace:'normal'}}>
    {row.purchasePrices?.length?row.purchasePrices.map(({price,currency,unit},index)=><div key={index}>{priceText(price,currency,languageCode)} {currency} / {materialItemName(unit,languageCode)}</div>):'—'}
   </TableCell>}
   <TableActionsCell languageCode={languageCode} showOpen={false} title={(row.canDelete===false||row.canDelete===undefined&&row.used)?m.inUse:undefined}>
    {onEdit&&<RecordOpenButton iconOnly actionIcon="edit" openPresentation="inline" aria-label={m.edit} disabled={disabled} onOpen={()=>onEdit(row)}/>}{onPick?<IconButton size="small" aria-label={t.select} disabled={disabled} onClick={()=>onPick(row)}><CheckCircleOutlineIcon fontSize="small"/></IconButton>:onDelete&&<DeleteActionButton aria-label={m.remove} disabled={disabled||row.canDelete===false||row.canDelete===undefined&&row.used} onClick={()=>onDelete(row)}/>}
   </TableActionsCell>
  </RecordRow>{editingId===row.id&&<TableRow data-material-item-editor><TableCell colSpan={columns} sx={{p:1}}>{renderEditor?.(row)}</TableCell></TableRow>}</React.Fragment>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={columns} languageCode={languageCode} loading={loading} error={error} onRetry={onRetry}/>}</RecordInteractionScope>
 </Table>
 {selected&&<AppDialog open fullWidth maxWidth="sm" onClose={()=>setChartId(null)} data-purchase-chart>
  <DialogTitle>{labels[0]} · {materialItemName(selected.base||selected.baseSnapshot,languageCode)}</DialogTitle>
  <DialogContent dividers>
   <Typography>{[materialVariantOwner(selected,languageCode),materialVariantType(selected,languageCode),selected.attributes?.color?.code].filter(Boolean).join(' · ')}</Typography>
   <Typography color="text.secondary">{series.length?labels[2]:labels[1]}</Typography>
   {series.map((s,i)=><PurchaseCurve key={i} series={s} lang={languageCode}/>)}
  </DialogContent>
  <DialogActions><Button onClick={()=>setChartId(null)}>{labels[3]}</Button></DialogActions>
 </AppDialog>}
 </TableContainer>;
}
