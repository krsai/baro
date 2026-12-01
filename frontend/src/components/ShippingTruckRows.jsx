import React from 'react';
import {Box,Button,IconButton,Stack} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DecimalAmountField from './DecimalAmountField';
export const truckText={ko:{title:'트럭 규격 · 대수',tonnage:'트럭 톤수',count:'대수',add:'트럭 추가',remove:'트럭 삭제'},en:{title:'Truck capacity · count',tonnage:'Capacity (ton)',count:'Vehicles',add:'Add truck',remove:'Remove truck'},vi:{title:'Tải trọng · số xe',tonnage:'Tải trọng (tấn)',count:'Số xe',add:'Thêm xe',remove:'Xóa xe'}};
export default function ShippingTruckRows({rows,onChange,disabled,languageCode}){
 const t=truckText[languageCode]||truckText.en;
 const patch=(index,key,value)=>onChange(rows.map((row,i)=>i===index?{...row,[key]:value}:row));
 return <Stack spacing={1} data-shipping-trucks>{rows.map((row,index)=><Box key={index} sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr) auto',gap:1,alignItems:'center'}}><DecimalAmountField fullWidth size="small" required label={t.tonnage} value={row.tonnage} disabled={disabled} decimalScale={2} maxIntegerDigits={3} onValueChange={next=>patch(index,'tonnage',next)}/><DecimalAmountField fullWidth size="small" required label={t.count} value={row.count} disabled={disabled} integerOnly maxIntegerDigits={6} onValueChange={next=>patch(index,'count',next)}/><IconButton type="button" color="error" disabled={disabled} aria-label={`${t.remove} ${index+1}`} onClick={()=>onChange(rows.filter((_,i)=>i!==index))}><DeleteOutlineIcon/></IconButton></Box>)}<Button type="button" variant="outlined" disabled={disabled||rows.length>=50} onClick={()=>onChange([...rows,{tonnage:'',count:''}])}>{t.add}</Button></Stack>;
}
