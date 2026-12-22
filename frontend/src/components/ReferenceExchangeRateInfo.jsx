import React from 'react';
import {Typography} from '@mui/material';
import {accountOverviewText} from '../constants/accountOverview';
import {formatNumericValue} from '../utils/numericPresentation.mjs';

export default function ReferenceExchangeRateInfo({snapshot,languageCode}){
 const t=accountOverviewText[languageCode]||accountOverviewText.en;
 const vnd=Number(snapshot?.rates?.VND),krw=Number(snapshot?.rates?.KRW);
 if(!snapshot||!Number.isFinite(vnd)||vnd<=0||!Number.isFinite(krw)||krw<=0)return null;
 const sources={Frankfurter:'https://frankfurter.dev/','ExchangeRate-API':'https://www.exchangerate-api.com'};
 const sourceUrl=sources[snapshot.source];
 return <Typography data-testid="exchange-rate-info" variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere'}}>
  {t.fxDate}: {snapshot.date} · 1 USD = {formatNumericValue(String(vnd))} VND · 1 KRW ≈ {formatNumericValue((vnd/krw).toFixed(4))} VND · {sourceUrl?<a href={sourceUrl} target="_blank" rel="noopener noreferrer">{snapshot.source}</a>:snapshot.source}{snapshot.stale?' · '+t.fxStale:''}
 </Typography>;
}
