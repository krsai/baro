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
  const background={IMPORT:'#1649D8',EXPORT:'#E55200'}[direction];
  return <Tooltip title={t[direction]}>
   <Box component="span" role="img" aria-label={t[direction]} data-shipping-trade-direction={direction}
    sx={{
     display:'inline-flex',alignItems:'center',justifyContent:'center',verticalAlign:'middle',
     width:24,height:24,borderRadius:'7px',
     color:background?'common.white':'text.secondary',
     bgcolor:background??'transparent',
    }}>
    <Icon fontSize="small"/>
   </Box>
  </Tooltip>;
 }
 return <Typography component="span" variant={caption?'caption':'body2'} color="text.secondary" data-shipping-trade-direction={direction} aria-label={t.title}>{t[direction]}</Typography>;
}
