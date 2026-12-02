import React,{memo,useMemo} from 'react';
import {Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {OrderItemsTableContainer} from './OrderColorDrag';
import {getStyleGroupPastelStyle} from '../utils/orderItemPresentation';
import {getSizeSetSizeCodes,getSizeSetGenderCodes,getGenderLabel} from '../constants/productAttributes';
export const shipmentCellKey=cell=>cell.itemId+':'+cell.gender+':'+cell.size;
export const shipmentLabel=(row,language)=>row?.[language==='ko'?'nameKo':language==='vi'?'nameVi':'nameEn']||row?.name||row?.code||'—';
export const shipmentStyleLabel=style=>style?.name||style?.code||'—';
export const shipmentNumber=value=>Number(value||0).toLocaleString('en-US');
export default function OrderShipmentGrid({data,text:t,languageCode,values={},onChange,disabled=false,remainingOnly=false}){
 const {visibleGroups,sizes,genders,styles}=useMemo(()=>{
 const groups=new Map();
 for(const cell of data.cells){const key=JSON.stringify([cell.style?.id??cell.itemId,cell.color?.id??cell.itemId]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(cell);}
 const allSizes=[...new Set([...getSizeSetSizeCodes(data.order.sizeSetCode),...data.cells.map(c=>c.size)])];
 const relevantSizes=allSizes.filter(size=>data.cells.some(c=>c.size===size&&(remainingOnly?c.remaining>0:c.ordered>0||c.shipped>0)));
 const sizes=onChange||!relevantSizes.length?allSizes:relevantSizes;
 const genders=[...new Set([...getSizeSetGenderCodes(data.order.sizeSetCode),...data.cells.map(c=>c.gender)])];
 const styles=[...new Set(data.cells.map(c=>c.style?.id??c.itemId))];
 const visibleGroups=[...groups.entries()].filter(([,cells])=>!remainingOnly||cells.some(c=>c.remaining>0));
 return {visibleGroups,sizes,genders,styles};
 },[data.cells,data.order.sizeSetCode,Boolean(onChange),remainingOnly]);
 const styleWidth=onChange?110:{xs:100,sm:150},colorWidth=onChange?100:{xs:80,sm:110};
 const pinned=(left,header=false)=>onChange?{}:{position:'sticky',left,zIndex:header?5:2};
 const totalSx={position:'sticky',right:0,zIndex:2,width:{xs:64,sm:88},minWidth:{xs:64,sm:88},bgcolor:'background.paper',borderLeft:'2px solid',borderColor:'divider',px:1.5};
 return <OrderItemsTableContainer doubleHeader sx={!onChange?{border:'1px solid',borderColor:'divider',borderRadius:2,'& thead tr:first-of-type th:first-of-type, & thead tr:first-of-type th:nth-of-type(2), & thead tr:first-of-type th:last-of-type':{zIndex:5}}:undefined}><Table data-testid="order-shipment-grid" data-table-kind={onChange?'entry':'summary'} data-table-layout={onChange?undefined:'fixed'} size="small" sx={{tableLayout:'fixed',minWidth:onChange?210+genders.length*sizes.length*50:{xs:244+genders.length*sizes.length*52,sm:348+genders.length*sizes.length*52},'& th, & td':{px:onChange ? .5 : 1},'& input':{textAlign:'right',px:.5},...(!onChange?{'& tbody tr:hover > td':{boxShadow:'inset 0 0 0 999px rgba(0,102,204,0.025)'}}:{})}}>
  <TableHead><TableRow><TableCell rowSpan={2} sx={{width:styleWidth,minWidth:styleWidth,...pinned(0,true)}}>{t.style}</TableCell><TableCell rowSpan={2} sx={{width:colorWidth,minWidth:colorWidth,...pinned(styleWidth,true)}}>{t.color}</TableCell>{genders.map(gender=><TableCell key={gender} colSpan={sizes.length} align="center" sx={{borderLeft:'2px solid',borderColor:'divider'}}>{getGenderLabel(gender,gender,languageCode)}</TableCell>)}{!onChange&&<TableCell rowSpan={2} align="right" sx={{...totalSx,zIndex:5}}>{t.totalRemaining}</TableCell>}</TableRow>
   <TableRow>{genders.flatMap(gender=>sizes.map((size,index)=><TableCell key={gender+':'+size} align="right" sx={{minWidth:onChange?62:46,...(!index?{borderLeft:'2px solid',borderColor:'divider'}:{})}}>{size}</TableCell>))}</TableRow></TableHead>
  <TableBody>{visibleGroups.map(([key,cells])=><ShipmentGridRow key={key} cells={cells} styleIndex={styles.indexOf(cells[0].style?.id??cells[0].itemId)} sizes={sizes} genders={genders} onChange={onChange} t={t} languageCode={languageCode} values={values} disabled={disabled}/>)}</TableBody>
 </Table></OrderItemsTableContainer>;
}

const ShipmentQuantityInput=memo(function ShipmentQuantityInput({cell,value,disabled,onChange,languageCode,text:t}){
 return <TextField size="small" value={value} placeholder={String(cell.remaining)} disabled={disabled} onChange={event=>onChange(shipmentCellKey(cell),event.target.value)} sx={{minWidth:48,'& .MuiOutlinedInput-root':{bgcolor:cell.ordered===0?'action.selected':'background.paper'}}} inputProps={{inputMode:'numeric',pattern:'[0-9]*','data-unordered':cell.ordered===0?'true':'false','aria-label':[shipmentStyleLabel(cell.style),shipmentLabel(cell.color,languageCode),getGenderLabel(cell.gender,cell.gender,languageCode),cell.size,t.current].filter(Boolean).join(' ')}}/>;
});

const ShipmentGridRow=memo(function ShipmentGridRow({cells,styleIndex,sizes,genders,onChange,t,languageCode,values,disabled}){
 const row=cells[0],tone=getStyleGroupPastelStyle(styleIndex);
 const styleWidth=onChange?110:{xs:100,sm:150},colorWidth=onChange?100:{xs:80,sm:110};
 const pinned=(left,header=false)=>onChange?{}:{position:'sticky',left,zIndex:header?5:2};
 const totalSx={position:'sticky',right:0,zIndex:2,width:{xs:64,sm:88},minWidth:{xs:64,sm:88},bgcolor:'background.paper',borderLeft:'2px solid',borderColor:'divider',px:1.5};
 return <TableRow sx={{'& > td':{backgroundColor:tone.background,borderBottomColor:tone.border}}}>
   <TableCell sx={{whiteSpace:'normal',overflowWrap:'anywhere',borderLeft:'4px solid',borderLeftColor:tone.accent,...pinned(0),...(!onChange?{fontWeight:600}:{})}}>{shipmentStyleLabel(row.style)}</TableCell><TableCell sx={pinned(styleWidth)}>{shipmentLabel(row.color,languageCode)}</TableCell>
   {genders.flatMap(gender=>sizes.map((size,index)=>{const cell=cells.find(c=>c.gender===gender&&c.size===size);return <TableCell key={gender+':'+size} align="right" sx={{verticalAlign:'top',...(!index?{borderLeft:'2px solid',borderColor:'divider'}:{})}}>{cell?<Stack spacing={.25}>
    {onChange?<ShipmentQuantityInput cell={cell} value={values[shipmentCellKey(cell)]??''} disabled={disabled} onChange={onChange} languageCode={languageCode} text={t}/>:<Typography variant="body2" component="span" color={cell.remaining>0?'primary.dark':'text.disabled'} fontWeight={cell.remaining>0?700:400} sx={{fontVariantNumeric:'tabular-nums',alignSelf:'flex-end',minWidth:32,textAlign:'center',px:.75,py:.5,borderRadius:1,...(cell.remaining>0?{bgcolor:'background.paper',boxShadow:'0 1px 2px rgba(0,0,0,0.06)'}:{opacity:.45})}} title={t.ordered+': '+shipmentNumber(cell.ordered)+' / '+t.shipped+': '+shipmentNumber(cell.shipped)}>{cell.remaining>0?shipmentNumber(cell.remaining):'—'}</Typography>}
    {!onChange&&cell.excess>0&&<Typography variant="caption" color="warning.main">+{shipmentNumber(cell.excess)}</Typography>}
   </Stack>:'—'}</TableCell>;}))}{!onChange&&<TableCell align="right" data-testid="shipment-row-balance" sx={totalSx}><Typography fontWeight={700} color={cells.some(c=>c.remaining>0)?'primary.dark':'text.disabled'} sx={{fontVariantNumeric:'tabular-nums'}}>{shipmentNumber(cells.reduce((sum,c)=>sum+c.remaining,0))}</Typography></TableCell>}
  </TableRow>;
},(previous,next)=>Object.keys(previous).length===Object.keys(next).length&&Object.keys(previous).every(key=>key==='values'||previous[key]===next[key])&&next.cells.every(cell=>previous.values[shipmentCellKey(cell)]===next.values[shipmentCellKey(cell)]));
