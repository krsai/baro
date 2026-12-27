import OrderQuantityStyles,{quantityInputProps} from './OrderQuantityStyles';
import {shipmentControlsText} from '../constants/shipmentControls';
import NumericTextField from './NumericTextField';
import React,{memo,useMemo} from 'react';
import {Stack,Table,TableBody,TableCell,TableHead,TableFooter,TableRow,TextField,Typography} from '@mui/material';
import {OrderItemsTableContainer} from './OrderColorDrag';
import {getStyleGroupPastelStyle} from '../utils/orderItemPresentation';
import {getSizeSetSizeCodes,getSizeSetGenderCodes,getGenderLabel} from '../constants/productAttributes';
export const shipmentCellKey=cell=>cell.itemId+':'+cell.gender+':'+cell.size;
export const shipmentLabel=(row,language)=>row?.[language==='ko'?'nameKo':language==='vi'?'nameVi':'nameEn']||row?.name||row?.code||'—';
export const shipmentStyleLabel=style=>style?.name||style?.code||'—';
export const shipmentNumber=value=>Number(value||0).toLocaleString('en-US');
const styleKey=cell=>cell.style?.id??cell.itemId;
export default function OrderShipmentGrid({data,text:t,languageCode,values={},onChange,disabled=false,remainingOnly=false}){
 const {visibleGroups,sizes,genders,styles,styleSpans}=useMemo(()=>{
 const groups=new Map();
 for(const cell of data.cells){const key=JSON.stringify([cell.style?.id??cell.itemId,cell.color?.id??cell.itemId]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(cell);}
 const allSizes=[...new Set([...getSizeSetSizeCodes(data.order.sizeSetCode),...data.cells.map(c=>c.size)])];
 const sizes=allSizes;
 const genders=[...new Set([...getSizeSetGenderCodes(data.order.sizeSetCode),...data.cells.map(c=>c.gender)])];
 const styles=[...new Set(data.cells.map(c=>c.style?.id??c.itemId))];
 const visibleGroups=[...groups.entries()].filter(([,cells])=>!remainingOnly||cells.some(c=>c.remaining>0)).sort((a,b)=>styles.indexOf(styleKey(a[1][0]))-styles.indexOf(styleKey(b[1][0])));
 const styleSpans=new Map();
 for(const [,cells] of visibleGroups)styleSpans.set(styleKey(cells[0]),(styleSpans.get(styleKey(cells[0]))||0)+1);
 return {visibleGroups,sizes,genders,styles,styleSpans};
 },[data.cells,data.order.sizeSetCode,Boolean(onChange),remainingOnly]);
 const totalsText=shipmentControlsText[languageCode]||shipmentControlsText.en;
 const totalCells=visibleGroups.flatMap(([,cells])=>cells);
 const columnTotals=new Map();
 let totalQuantity=0;
 for(const cell of totalCells){
  const quantity=onChange?Number(values[shipmentCellKey(cell)]||0):cell.shipped;
  const key=cell.gender+':'+cell.size;
  columnTotals.set(key,(columnTotals.get(key)??0)+quantity);
  totalQuantity+=quantity;
 }
 const styleWidth=180,colorWidth=120;
 const pinned=(left,header=false)=>({position:'sticky',left,zIndex:header?5:2});
 const totalSx={position:'sticky',right:0,zIndex:2,width:{xs:64,sm:88},minWidth:{xs:64,sm:88},bgcolor:'background.paper',borderLeft:'2px solid',borderColor:'divider',px:1.5};
 return <>{onChange&&<OrderQuantityStyles/>}<OrderItemsTableContainer doubleHeader sx={{border:'1px solid',borderColor:'divider',borderRadius:1,'& thead tr:first-of-type th:first-of-type, & thead tr:first-of-type th:nth-of-type(2), & thead tr:first-of-type th:last-of-type':{zIndex:5}}}><Table data-testid="order-shipment-grid" data-table-kind={onChange?'entry':'summary'} data-table-layout={onChange?undefined:'fixed'} size="small" sx={{tableLayout:'fixed',minWidth:300+genders.length*sizes.length*(onChange?68:84)+(onChange?88:176),'& th, & td':{px:.75,py:.75},'& input':{textAlign:'right',px:.5},...(!onChange?{'& tbody tr:hover > td':{boxShadow:'inset 0 0 0 999px rgba(0,102,204,0.025)'}}:{})}}>
  <TableHead><TableRow><TableCell rowSpan={2} sx={{width:styleWidth,minWidth:styleWidth,...pinned(0,true)}}>{t.style}</TableCell><TableCell rowSpan={2} sx={{width:colorWidth,minWidth:colorWidth,...pinned(styleWidth,true)}}>{t.color}</TableCell>{genders.map(gender=><TableCell key={gender} colSpan={sizes.length} align="center" sx={{borderLeft:'2px solid',borderColor:'divider'}}>{getGenderLabel(gender,gender,languageCode)}</TableCell>)}<TableCell rowSpan={2} align="right" sx={{width:88}}>{onChange?t.total:t.shipped}</TableCell>{!onChange&&<TableCell rowSpan={2} align="right" sx={{...totalSx,zIndex:5}}>{t.totalRemaining}</TableCell>}</TableRow>
   <TableRow>{genders.flatMap(gender=>sizes.map((size,index)=><TableCell key={gender+':'+size} align="right" sx={{minWidth:onChange?62:46,...(!index?{borderLeft:'2px solid',borderColor:'divider'}:{})}}>{size}</TableCell>))}</TableRow></TableHead>
  <TableBody>{visibleGroups.map(([key,cells],index)=><ShipmentGridRow key={key} cells={cells} styleRowSpan={index>0&&styleKey(visibleGroups[index-1][1][0])===styleKey(cells[0])?0:styleSpans.get(styleKey(cells[0]))} styleIndex={styles.indexOf(styleKey(cells[0]))} sizes={sizes} genders={genders} onChange={onChange} t={t} languageCode={languageCode} values={values} disabled={disabled}/>)}</TableBody>
 <TableFooter sx={{'& td':{position:'sticky',bottom:0,zIndex:3,bgcolor:'background.paper',fontWeight:700,borderTop:'2px solid',borderColor:'divider'}}}><TableRow>
  <TableCell colSpan={2} sx={{left:0,zIndex:4}}>{totalsText.inputTotal}</TableCell>
  {genders.flatMap(gender=>sizes.map(size=><TableCell key={gender+':'+size} align="right">{shipmentNumber(columnTotals.get(gender+':'+size)??0)}</TableCell>))}
  <TableCell align="right" data-testid="shipment-input-total" sx={onChange?{right:0,zIndex:4}:undefined}>{shipmentNumber(totalQuantity)}</TableCell>
  {!onChange&&<TableCell align="right" sx={{right:0,zIndex:4}}>{shipmentNumber(totalCells.reduce((sum,cell)=>sum+cell.remaining,0))}</TableCell>}
 </TableRow></TableFooter>
 </Table></OrderItemsTableContainer></>;
}

const ShipmentQuantityInput=memo(function ShipmentQuantityInput({cell,value,disabled,onChange,languageCode,text:t}){
 return <NumericTextField data-order-quantity InputProps={quantityInputProps} size="small" value={value} placeholder={String(cell.remaining)} disabled={disabled} onChange={event=>onChange(shipmentCellKey(cell),event.target.value)} sx={{minWidth:48,'& .MuiOutlinedInput-root':{bgcolor:cell.ordered===0?'action.selected':'background.paper'}}} inputProps={{inputMode:'numeric',pattern:'[0-9]*','data-unordered':cell.ordered===0?'true':'false','aria-label':[shipmentStyleLabel(cell.style),shipmentLabel(cell.color,languageCode),getGenderLabel(cell.gender,cell.gender,languageCode),cell.size,t.current].filter(Boolean).join(' ')}}/>;
});

const ShipmentGridRow=memo(function ShipmentGridRow({cells,styleIndex,styleRowSpan,sizes,genders,onChange,t,languageCode,values,disabled}){
 const row=cells[0],tone=getStyleGroupPastelStyle(styleIndex);
 const styleWidth=180;
 const pinned=(left,header=false)=>({position:'sticky',left,zIndex:header?5:2});
 const totalSx={position:'sticky',right:0,zIndex:2,width:{xs:64,sm:88},minWidth:{xs:64,sm:88},bgcolor:'background.paper',borderLeft:'2px solid',borderColor:'divider',px:1.5};
 return <TableRow sx={{'& > td':{backgroundColor:tone.background,borderBottomColor:tone.border}}}>
   {styleRowSpan>0&&<TableCell rowSpan={styleRowSpan} sx={{whiteSpace:'normal',overflowWrap:'anywhere',borderLeft:'4px solid',borderLeftColor:tone.accent,...pinned(0),...(!onChange?{fontWeight:600}:{})}}>{shipmentStyleLabel(row.style)}</TableCell>}<TableCell sx={pinned(styleWidth)}>{shipmentLabel(row.color,languageCode)}</TableCell>
   {genders.flatMap(gender=>sizes.map((size,index)=>{const cell=cells.find(c=>c.gender===gender&&c.size===size);return <TableCell key={gender+':'+size} align="right" sx={{verticalAlign:'top',...(!index?{borderLeft:'2px solid',borderColor:'divider'}:{})}}>{cell?<Stack spacing={.25}>
    {onChange?<ShipmentQuantityInput cell={cell} value={values[shipmentCellKey(cell)]??''} disabled={disabled} onChange={onChange} languageCode={languageCode} text={t}/>:<Typography variant="body2" component="span" data-testid="shipment-cell-ratio" data-activity={cell.ordered>0||cell.shipped>0?'active':'empty'} color={cell.ordered>0||cell.shipped>0?'text.primary':'text.disabled'} fontWeight={cell.ordered>0||cell.shipped>0?600:400} sx={{fontVariantNumeric:'tabular-nums',alignSelf:'stretch',whiteSpace:'nowrap',borderRadius:.5,px:.5,py:.25,bgcolor:cell.ordered>0||cell.shipped>0?'background.paper':'action.hover'}} title={t.shipped+': '+shipmentNumber(cell.shipped)+' / '+t.ordered+': '+shipmentNumber(cell.ordered)}><span data-testid="shipment-cell-shipped">{shipmentNumber(cell.shipped)}</span><span> / </span><span>{shipmentNumber(cell.ordered)}</span></Typography>}
    {!onChange&&cell.excess>0&&<Typography align="right" variant="caption" color="warning.main">+{shipmentNumber(cell.excess)}</Typography>}
   </Stack>:'—'}</TableCell>;}))}<TableCell align="right" sx={{fontWeight:700,fontVariantNumeric:'tabular-nums'}} data-testid="shipment-row-shipped">{shipmentNumber(cells.reduce((sum,c)=>sum+(onChange?Number(values[shipmentCellKey(c)]||0):c.shipped),0))}</TableCell>{!onChange&&<TableCell align="right" data-testid="shipment-row-balance" sx={totalSx}><Typography fontWeight={700} color={cells.some(c=>c.remaining>0)?'primary.dark':'text.disabled'} sx={{fontVariantNumeric:'tabular-nums'}}>{shipmentNumber(cells.reduce((sum,c)=>sum+c.remaining,0))}</Typography></TableCell>}
  </TableRow>;
},(previous,next)=>Object.keys(previous).length===Object.keys(next).length&&Object.keys(previous).every(key=>key==='values'||previous[key]===next[key])&&next.cells.every(cell=>previous.values[shipmentCellKey(cell)]===next.values[shipmentCellKey(cell)]));
