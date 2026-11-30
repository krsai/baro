import React from 'react';
import {Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {OrderItemsTableContainer} from './OrderColorDrag';
import {getStyleGroupPastelStyle} from '../utils/orderItemPresentation';
import {getSizeSetSizeCodes,getSizeSetGenderCodes,getGenderLabel} from '../constants/productAttributes';
export const shipmentCellKey=cell=>cell.itemId+':'+cell.gender+':'+cell.size;
export const shipmentLabel=(row,language)=>row?.[language==='ko'?'nameKo':language==='vi'?'nameVi':'nameEn']||row?.name||row?.code||'—';
export const shipmentStyleLabel=style=>style?.name||style?.code||'—';
export const shipmentNumber=value=>Number(value||0).toLocaleString('en-US');
export default function OrderShipmentGrid({data,text:t,languageCode,values={},onChange,disabled=false,remainingOnly=false}){
 const groups=new Map();
 for(const cell of data.cells){const key=JSON.stringify([cell.style?.id??cell.itemId,cell.color?.id??cell.itemId]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(cell);}
 const allSizes=[...new Set([...getSizeSetSizeCodes(data.order.sizeSetCode),...data.cells.map(c=>c.size)])];
 const relevantSizes=allSizes.filter(size=>data.cells.some(c=>c.size===size&&(remainingOnly?c.remaining>0:c.ordered>0||c.shipped>0)));
 const sizes=onChange||!relevantSizes.length?allSizes:relevantSizes;
 const genders=[...new Set([...getSizeSetGenderCodes(data.order.sizeSetCode),...data.cells.map(c=>c.gender)])];
 const styles=[...new Set(data.cells.map(c=>c.style?.id??c.itemId))];
 return <OrderItemsTableContainer doubleHeader><Table data-testid="order-shipment-grid" data-table-kind={onChange?'entry':'summary'} size="small" sx={{...(onChange?{tableLayout:'fixed',minWidth:210+genders.length*sizes.length*50}:{}),'& th, & td':{px:.5},'& input':{textAlign:'right',px:.5}}}>
  <TableHead><TableRow><TableCell rowSpan={2} sx={{width:110,minWidth:110}}>{t.style}</TableCell><TableCell rowSpan={2} sx={{width:100,minWidth:100}}>{t.color}</TableCell>{genders.map(gender=><TableCell key={gender} colSpan={sizes.length} align="center" sx={{borderLeft:'2px solid',borderColor:'divider'}}>{getGenderLabel(gender,gender,languageCode)}</TableCell>)}</TableRow>
   <TableRow>{genders.flatMap(gender=>sizes.map((size,index)=><TableCell key={gender+':'+size} align="right" sx={{minWidth:onChange?62:46,...(!index?{borderLeft:'2px solid',borderColor:'divider'}:{})}}>{size}</TableCell>))}</TableRow></TableHead>
  <TableBody>{[...groups.entries()].filter(([,cells])=>!remainingOnly||cells.some(c=>c.remaining>0)).map(([key,cells])=>{const row=cells[0],tone=getStyleGroupPastelStyle(styles.indexOf(row.style?.id??row.itemId));return <TableRow key={key} sx={{'& > td':{backgroundColor:tone.background,borderBottomColor:tone.border}}}>
   <TableCell sx={{whiteSpace:'normal',overflowWrap:'anywhere',borderLeft:'4px solid',borderLeftColor:tone.accent}}>{shipmentStyleLabel(row.style)}</TableCell><TableCell>{shipmentLabel(row.color,languageCode)}</TableCell>
   {genders.flatMap(gender=>sizes.map((size,index)=>{const cell=cells.find(c=>c.gender===gender&&c.size===size);return <TableCell key={gender+':'+size} align="right" sx={{verticalAlign:'top',...(!index?{borderLeft:'2px solid',borderColor:'divider'}:{})}}>{cell?<Stack spacing={.25}>
    {onChange?<TextField size="small" value={values[shipmentCellKey(cell)]??''} placeholder={String(cell.remaining)} disabled={disabled} onChange={event=>onChange(shipmentCellKey(cell),event.target.value)} sx={{minWidth:48,'& .MuiOutlinedInput-root':{bgcolor:cell.ordered===0?'action.selected':'background.paper'}}} inputProps={{inputMode:'numeric',pattern:'[0-9]*','data-unordered':cell.ordered===0?'true':'false','aria-label':[shipmentStyleLabel(row.style),shipmentLabel(row.color,languageCode),getGenderLabel(gender,gender,languageCode),size,t.current].filter(Boolean).join(' ')}}/>:<Typography variant="body2" color={cell.remaining>0?'text.primary':'text.disabled'} fontWeight={cell.remaining>0?700:400} title={t.ordered+': '+shipmentNumber(cell.ordered)+' / '+t.shipped+': '+shipmentNumber(cell.shipped)}>{cell.remaining>0?shipmentNumber(cell.remaining):'—'}</Typography>}
    {!onChange&&cell.excess>0&&<Typography variant="caption" color="warning.main">+{shipmentNumber(cell.excess)}</Typography>}
   </Stack>:'—'}</TableCell>;}))}
  </TableRow>;})}</TableBody>
 </Table></OrderItemsTableContainer>;
}
