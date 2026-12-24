import React from 'react';
import {Box,Tooltip,Typography} from '@mui/material';
import ImportIcon from '@mui/icons-material/SouthWestRounded';
import ExportIcon from '@mui/icons-material/NorthEastRounded';
import DomesticIcon from '@mui/icons-material/LocalShippingOutlined';
import CrossTradeIcon from '@mui/icons-material/SwapHoriz';
import UnknownIcon from '@mui/icons-material/HelpOutline';
import {shippingTradeDirection,shippingTradeDirectionText} from '../utils/shippingTradeDirection.mjs';

export default function ShippingTradeDirection({job,companyCountry,languageCode,caption=false,iconOnly=false}){
 const t=shippingTradeDirectionText[languageCode]||shippingTradeDirectionText.en;
 const direction=shippingTradeDirection(job,companyCountry);
 if(iconOnly){
  const Icon={IMPORT:ImportIcon,EXPORT:ExportIcon,DOMESTIC:DomesticIcon,CROSS_TRADE:CrossTradeIcon,UNCONFIRMED:UnknownIcon}[direction];
  const arrowColor={IMPORT:'#477FC6',EXPORT:'#D17332'}[direction];
  return <Tooltip title={t[direction]}>
   <Box component="span" role="img" aria-label={t[direction]} data-shipping-trade-direction={direction}
    sx={{
     display:'inline-flex',alignItems:'center',justifyContent:'center',verticalAlign:'middle',
     width:20,height:20,borderRadius:'5px',
     color:arrowColor??'text.secondary',
     bgcolor:arrowColor?'common.white':'transparent',
    }}>
    <Icon sx={{fontSize:arrowColor?16:20}}/>
   </Box>
  </Tooltip>;
 }
 return <Typography component="span" variant={caption?'caption':'body2'} color="text.secondary" data-shipping-trade-direction={direction} aria-label={t.title}>{t[direction]}</Typography>;
}
