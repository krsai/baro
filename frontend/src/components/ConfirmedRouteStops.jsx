import React from 'react';
import {Stack,Typography} from '@mui/material';
import FreightRouteStops from './FreightRouteStops';

const labels={
 ko:{title:'접수 후 경유지',direct:'추가 경유지 없이 운송'},
 en:{title:'Confirmed intermediate stops',direct:'No intermediate stops'},
 vi:{title:'Điểm dừng sau tiếp nhận',direct:'Không có điểm dừng trung gian'}
};

export default function ConfirmedRouteStops({languageCode,mode,service,scope,stops,confirmedOrigin,onChange,disabled}){
 if(!Array.isArray(stops)||(onChange&&!scope))return null;
 const requested=scope?.stops||[];
 const sameStops=requested.length===stops.length&&requested.every((stop,i)=>['after','kind','place','pickup','arrangedBy'].every(key=>stop[key]===stops[i][key]));
 if(!onChange&&sameStops)return null;
 const t=labels[languageCode]||labels.en;
 return <Stack spacing={.75} data-confirmed-route-stops>
  <Typography variant="subtitle2">{t.title}</Typography>
  {!onChange&&!stops.length?<Typography variant="body2">{t.direct}</Typography>:<FreightRouteStops mode={mode} service={service} scope={scope} stops={stops} pickupLocked={Boolean(confirmedOrigin)} languageCode={languageCode} onChange={onChange} disabled={disabled}/>}
 </Stack>;
}
