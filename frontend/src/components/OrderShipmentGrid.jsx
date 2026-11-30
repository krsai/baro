import React from 'react';
import {Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {OrderItemsTableContainer} from './OrderColorDrag';
import {getStyleGroupPastelStyle} from '../utils/orderItemPresentation';
import {getSizeSetSizeCodes} from '../constants/productAttributes';
export const shipmentCellKey=cell=>cell.itemId+':'+cell.size;
export const shipmentLabel=(row,language)=>row?.[language==='ko'?'nameKo':language==='vi'?'nameVi':'nameEn']||row?.name||row?.code||'—';
export const shipmentNumber=value=>Number(value||0).toLocaleString('en-US');
export default function OrderShipmentGrid({data,text:t,languageCode,values,onChange,disabled=false}){
 const groups=[...new Map(data.cells.map(cell=>[cell.itemId,cell])).values()];
 const keys=new Set(data.cells.map(cell=>cell.size));
 const sizes=[...getSizeSetSizeCodes(data.order.sizeSetCode).filter(size=>keys.has(size)),...keys].filter((size,index,all)=>all.indexOf(size)===index);
 const styleIds=[...new Set(groups.map(row=>row.style?.id))];
 const cells=new Map(data.cells.map(cell=>[shipmentCellKey(cell),cell]));
 return <OrderItemsTableContainer><Table data-testid="order-shipment-grid" data-table-kind={onChange?'entry':'summary'} size="small"><TableHead><TableRow>{[t.style,t.color,t.gender,...sizes].map((label,i)=><TableCell key={i} align={i>2?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{groups.map(row=><TableRow key={row.itemId} sx={getStyleGroupPastelStyle(styleIds.indexOf(row.style?.id))}>
  <TableCell sx={{whiteSpace:'nowrap'}}>{row.style?.code||row.style?.name||'—'}</TableCell><TableCell>{shipmentLabel(row.color,languageCode)}</TableCell><TableCell>{t[row.gender]||row.gender||'—'}</TableCell>
  {sizes.map(size=>{const cell=cells.get(row.itemId+':'+size);if(!cell)return <TableCell key={size}>—</TableCell>;const key=shipmentCellKey(cell);return <TableCell key={size} align="right" sx={{minWidth:125}}><Stack spacing={.5}>
   {onChange?<TextField size="small" value={values[key]??''} placeholder={String(cell.remaining)} disabled={disabled} onChange={event=>onChange(key,event.target.value)} inputProps={{inputMode:'numeric',pattern:'[0-9]*','aria-label':[row.style?.code,shipmentLabel(row.color,languageCode),t[row.gender]||row.gender,size,t.current].filter(Boolean).join(' ')}}/>:<Typography variant="body2">{t.shipped}: {shipmentNumber(cell.shipped)}</Typography>}
   <Typography variant="caption" color="text.secondary">{t.ordered}: {shipmentNumber(cell.ordered)} / {t.remaining}: {shipmentNumber(cell.remaining)}</Typography>
   {onChange&&<Typography variant="caption" color="text.secondary">{t.shipped}: {shipmentNumber(cell.shipped)}</Typography>}
   {cell.excess>0&&<Typography variant="caption" color="warning.main">{t.excess}: {shipmentNumber(cell.excess)}</Typography>}
  </Stack></TableCell>;})}
 </TableRow>)}</TableBody></Table></OrderItemsTableContainer>;
}
