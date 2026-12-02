import React from 'react';
import {Box,Typography} from '@mui/material';
import Ship from '@mui/icons-material/DirectionsBoatOutlined';
import Plane from '@mui/icons-material/FlightTakeoffOutlined';
import Truck from '@mui/icons-material/LocalShippingOutlined';
import {mainCarriagePayer} from '../utils/shippingIncoterms.mjs';
import {mainCarriageScope} from '../utils/shippingRoute.mjs';

const labels={
 ko:{SEA:'해상 운송',AIR:'항공 운송',EXPRESS:'항공 특송',INCLUDED:'당사 정산 포함',EXCLUDED:'당사 정산 제외',PARTIAL:'당사 일부 정산',UNCONFIRMED:'정산 범위 미정',SELLER:'매도인 운임 부담',BUYER:'매수인 운임 부담',term:'기준',unknown:'운임 부담 미정',planIncluded:'내부 정산 계획 · 포함',planExcluded:'내부 정산 계획 · 제외'},
 en:{SEA:'Ocean freight',AIR:'Air freight',EXPRESS:'Air express',INCLUDED:'In our settlement scope',EXCLUDED:'Outside our settlement scope',PARTIAL:'Partly in our settlement scope',UNCONFIRMED:'Settlement scope unconfirmed',SELLER:'seller pays freight',BUYER:'buyer pays freight',term:'·',unknown:'Freight payer unconfirmed',planIncluded:'Internal settlement plan · Included',planExcluded:'Internal settlement plan · Excluded'},
 vi:{SEA:'Vận tải biển',AIR:'Vận tải hàng không',EXPRESS:'Chuyển phát nhanh hàng không',INCLUDED:'Có quyết toán qua chúng tôi',EXCLUDED:'Ngoài phạm vi quyết toán',PARTIAL:'Quyết toán một phần',UNCONFIRMED:'Chưa rõ phạm vi quyết toán',SELLER:'người bán chịu cước',BUYER:'người mua chịu cước',term:'·',unknown:'Chưa rõ bên chịu cước',planIncluded:'Kế hoạch quyết toán nội bộ · Có',planExcluded:'Kế hoạch quyết toán nội bộ · Không'}
};

const confirmedLabels={
 ko:{INCLUDED:'접수 후 정산 포함',EXCLUDED:'접수 후 정산 제외',PARTIAL:'접수 후 일부 정산',UNCONFIRMED:'접수 후 정산 범위 미정'},
 en:{INCLUDED:'After acceptance · Included',EXCLUDED:'After acceptance · Excluded',PARTIAL:'After acceptance · Partly included',UNCONFIRMED:'After acceptance · Scope unconfirmed'},
 vi:{INCLUDED:'Sau tiếp nhận · Có quyết toán',EXCLUDED:'Sau tiếp nhận · Không quyết toán',PARTIAL:'Sau tiếp nhận · Quyết toán một phần',UNCONFIRMED:'Sau tiếp nhận · Chưa rõ phạm vi quyết toán'}
};

const roadLabels={ko:'트럭 운송',en:'Road freight',vi:'Vận tải đường bộ'};

export default function FreightMainCarriage({mode,service,incoterms,namedPlace,scope,pickup,languageCode,internalSettlement,confirmedCoverage,inDiagram=false}){
 const settlement=mainCarriageScope(mode,service,scope,pickup);
 if(!settlement)return null;
 const t=labels[languageCode]||labels.en;
 const payer=mainCarriagePayer(incoterms,mode);
 const term=[incoterms,namedPlace].filter(Boolean).join(' ');
 const payerText=payer?[term,t.term,t[payer]].join(' '):[incoterms,t.unknown].filter(Boolean).join(' · ');
 const confirmed=(confirmedLabels[languageCode]||confirmedLabels.en)[confirmedCoverage];
 const Icon=mode==='SEA'?Ship:mode==='ROAD'?Truck:Plane;
 return <Box data-main-carriage={mode} sx={{
  minWidth:0,py:inDiagram?1:.625,px:inDiagram?1.25:0,display:'flex',alignItems:inDiagram?'flex-start':'center',
  flexDirection:inDiagram?'column':'row',flexWrap:'wrap',columnGap:1,rowGap:.5,
  ...(inDiagram?{border:1,borderColor:settlement==='INCLUDED'||settlement==='PARTIAL'?'primary.main':'divider',borderRadius:1.5,bgcolor:'background.paper'}:{})
 }}>
  <Box sx={{display:'inline-flex',alignItems:'center',gap:.625}}>
   <Icon sx={{fontSize:18,color:'primary.main'}}/>
   <Typography variant={inDiagram?'caption':'body2'} fontWeight={650}>{mode==='ROAD'?(roadLabels[languageCode]||roadLabels.en):t[service==='EXPRESS'?'EXPRESS':mode]}</Typography>
  </Box>
  <Typography variant="caption" data-settlement-scope={settlement} sx={{
   px:.75,py:.125,borderRadius:1,lineHeight:1.5,fontWeight:600,
   color:settlement==='INCLUDED'||settlement==='PARTIAL'?'primary.main':'text.secondary',bgcolor:'action.hover'
  }}>{t[settlement]}</Typography>
  {confirmed&&settlement!==confirmedCoverage&&<Typography variant="caption" data-confirmed-settlement={confirmedCoverage} fontWeight={600}>
   {confirmed}
  </Typography>}
  <Typography variant="caption" data-freight-payer={payer||'UNCONFIRMED'} color="text.secondary" sx={{
   minWidth:0,overflowWrap:'anywhere',wordBreak:'keep-all',textAlign:inDiagram?'center':'start'
  }}>{payerText}</Typography>
  {['INCLUDED','EXCLUDED'].includes(internalSettlement)&&<Typography variant="caption" color="text.secondary" data-internal-settlement={internalSettlement}>
   {internalSettlement==='INCLUDED'?t.planIncluded:t.planExcluded}
  </Typography>}
 </Box>;
}
