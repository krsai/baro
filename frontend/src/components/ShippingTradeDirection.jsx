import React from 'react';
import {Typography} from '@mui/material';
import {shippingTradeDirection,shippingTradeDirectionText} from '../utils/shippingTradeDirection.mjs';

export default function ShippingTradeDirection({job,companyCountry,languageCode,caption=false}){
 const t=shippingTradeDirectionText[languageCode]||shippingTradeDirectionText.en;
 return <Typography component="span" variant={caption?'caption':'body2'} color="text.secondary" data-shipping-trade-direction={shippingTradeDirection(job,companyCountry)} aria-label={t.title}>{t[shippingTradeDirection(job,companyCountry)]}</Typography>;
}
