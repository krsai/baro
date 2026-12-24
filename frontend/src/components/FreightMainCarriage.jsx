import React from 'react';
import {Box,ButtonBase,Tooltip,Typography} from '@mui/material';
import Ship from '@mui/icons-material/DirectionsBoatOutlined';
import Plane from '@mui/icons-material/FlightTakeoffOutlined';
import Truck from '@mui/icons-material/LocalShippingOutlined';
import {mainCarriagePayer,usesIncoterms} from '../utils/shippingIncoterms.mjs';
import {mainCarriageScope} from '../utils/shippingRoute.mjs';

const labels={
 ko:{SEA:'해상 운송',AIR:'항공 운송',ROAD:'트럭 운송',EXPRESS:'항공 특송',SELLER:'매도인 운임 부담',BUYER:'매수인 운임 부담',required:'Incoterms 선택 필요'},
 en:{SEA:'Ocean freight',AIR:'Air freight',ROAD:'Road freight',EXPRESS:'Air express',SELLER:'Seller pays freight',BUYER:'Buyer pays freight',required:'Select Incoterms'},
 vi:{SEA:'Vận tải biển',AIR:'Vận tải hàng không',ROAD:'Vận tải đường bộ',EXPRESS:'Chuyển phát nhanh hàng không',SELLER:'Người bán chịu cước',BUYER:'Người mua chịu cước',required:'Chọn Incoterms'}
};

export default function FreightMainCarriage({mode,service,incoterms,namedPlace,scope,pickup,languageCode,inDiagram=false,onClick,disabled}){
 const settlement=mainCarriageScope(mode,service,scope,pickup);
 if(!settlement)return null;
 const t=labels[languageCode]||labels.en;
 const payer=mainCarriagePayer(incoterms,mode,service);
 const payerText=payer?[incoterms,t[payer]].join(' · '):t.required;
 const fullText=[payerText,namedPlace].filter(Boolean).join(' · ');
 const Icon=mode==='SEA'?Ship:mode==='ROAD'?Truck:Plane;
 return <Box component={onClick?ButtonBase:'div'} onClick={onClick} disabled={onClick?disabled:undefined} aria-label={onClick?t[service==='EXPRESS'?'EXPRESS':mode]:undefined} data-main-carriage={mode} sx={{
  position:'relative',minWidth:0,overflow:'hidden',py:inDiagram?1:.625,px:inDiagram?1.25:0,
  display:'flex',alignItems:inDiagram?'stretch':'center',flexDirection:inDiagram?'column':'row',gap:.5,
  ...(inDiagram?{border:1,borderColor:settlement==='INCLUDED'||settlement==='PARTIAL'?'primary.main':'divider',borderRadius:1.5,bgcolor:'background.paper'}:{})
 }}>
  {inDiagram&&<Icon aria-hidden="true" sx={{position:'absolute',right:4,bottom:0,fontSize:48,opacity:.07,color:'primary.main',pointerEvents:'none'}}/>}
  <Tooltip describeChild title={t[service==='EXPRESS'?'EXPRESS':mode]}><Typography data-card-title noWrap variant={inDiagram?'caption':'body2'} fontWeight={650} sx={{minWidth:0,lineHeight:1.5,textAlign:inDiagram?'center':'start'}}>{t[service==='EXPRESS'?'EXPRESS':mode]}</Typography></Tooltip>
  {usesIncoterms(mode,service)&&<Tooltip describeChild title={fullText}><Typography noWrap tabIndex={onClick?undefined:0} variant="caption" data-freight-payer={payer||'REQUIRED'} color="text.secondary" sx={{minWidth:0,lineHeight:1.5,textAlign:inDiagram?'center':'start'}}>{payerText}</Typography></Tooltip>}
 </Box>;
}
