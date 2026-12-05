import React, {Children, useId, useState} from 'react';
import {Box, Button, ButtonBase, Checkbox, FormControlLabel, IconButton, MenuItem, Popover, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography} from '@mui/material';
import Add from '@mui/icons-material/Add';
import Close from '@mui/icons-material/Close';
import ExpandMore from '@mui/icons-material/ExpandMore';

import {routeNodes, routeScopeText} from '../constants/freightRouteScope';

const labels = {
  ko: {pickup:'고객이 이곳까지 반입 · 여기서 픽업',pickupTag:'고객 반입 → 포워더 픽업',arranger:'시설 수배 (선택)',CUSTOMER:'고객 수배',FORWARDER:'포워더 수배',add:'경유지 추가', edit:'경유지 수정', remove:'경유지 삭제', kind:'경유지 유형', place:'시설명 또는 주소 (선택)', order:'위치', first:'이 구간의 첫 경유지', after:'다음', apply:'적용', cancel:'취소', direct:'직행', PACKING_CENTER:'포장센터', CFS:'CFS', OTHER:'기타 장소'},
  en: {pickup:'Customer delivers here for pickup',pickupTag:'Customer delivers → forwarder collects',arranger:'Facility arranged by (optional)',CUSTOMER:'Customer-arranged',FORWARDER:'Forwarder-arranged',add:'Add stop', edit:'Edit stop', remove:'Remove stop', kind:'Stop type', place:'Facility or address (optional)', order:'Position', first:'First stop on this leg', after:'After', apply:'Apply', cancel:'Cancel', direct:'Direct', PACKING_CENTER:'Packing center', CFS:'CFS', OTHER:'Other location'},
  vi: {pickup:'Khách tự chở hàng đến đây để bàn giao',pickupTag:'Khách giao → đơn vị giao nhận lấy hàng',arranger:'Bên bố trí cơ sở (tùy chọn)',CUSTOMER:'Khách bố trí',FORWARDER:'Đơn vị giao nhận bố trí',add:'Thêm điểm dừng', edit:'Sửa điểm dừng', remove:'Xóa điểm dừng', kind:'Loại điểm dừng', place:'Tên cơ sở hoặc địa chỉ (tùy chọn)', order:'Vị trí', first:'Điểm đầu tiên trên chặng này', after:'Sau', apply:'Áp dụng', cancel:'Hủy', direct:'Đi thẳng', PACKING_CENTER:'Trung tâm đóng gói', CFS:'CFS', OTHER:'Địa điểm khác'},
};

export function routeStopLabel(stop,languageCode,hidePickup=false) {
  const t = labels[languageCode] || labels.en;
  return [t[stop.kind], stop.place, t[stop.arrangedBy], !hidePickup && stop.pickup==='CUSTOMER_DELIVERS' && t.pickupTag].filter(Boolean).join(' · ');
}

export default function FreightRouteStops({mode, service, scope, stops=[], maxStops=50, languageCode, disabled=false, pickupLocked=false, onChange, children, track, carriage}) {
  const [draft, setDraft] = useState(null);
  const titleId = useId();
  const t = labels[languageCode] || labels.en;
  const r = routeScopeText[languageCode] || routeScopeText.en;
  const nodes = routeNodes(mode, service);
  const start = nodes.indexOf(scope?.start), end = nodes.indexOf(scope?.end);
  const standaloneSummary = !children && !onChange;
  const legs = standaloneSummary ? nodes.slice(0,-1) : start >= 0 && end > start ? nodes.slice(start, end) : [];
  const cards = Children.toArray(children);
  const carriageAfter=mode==='ROAD'||service==='EXPRESS'?0:1;
  const slot=index=>index+(carriage&&index>carriageAfter?1:0);
  const slotCount=nodes.length+(carriage?1:0);
  const name = node => mode === 'ROAD' ? r[node === 'ORIGIN_DOOR' ? 'truckOrigin' : 'truckDestination']
    : mode === 'AIR' && node.endsWith('TERMINAL') ? r[node === 'ORIGIN_TERMINAL' ? 'originAirport' : 'destinationAirport'] : r[node];
  const legName = node => name(node)+' → '+name(nodes[nodes.indexOf(node)+1]);
  const stopName = stop => routeStopLabel(stop, languageCode, pickupLocked);
  const addingDisabled = disabled || stops.length >= maxStops;
  const group = node => stops.filter(stop => stop.after === node);
  const draftGroup = draft ? group(draft.after).filter(stop => stop.id !== draft.id) : [];
  let insertionBetween='';
  if (draft) {
    const index=draftGroup.findIndex(stop=>stop.id===draft.predecessor);
    const before=draftGroup[index], after=draftGroup[index+1];
    const from=before ? before.place || t[before.kind] : name(draft.after);
    const to=after ? after.place || t[after.kind] : name(nodes[nodes.indexOf(draft.after)+1]);
    insertionBetween=from+' → '+to;
  }
  const openAdd = (anchorEl, after, predecessor) => setDraft({anchorEl, after, predecessor, kind:'PACKING_CENTER', place:''});
  const openEdit = (anchorEl, stop, predecessor) => setDraft({...stop, anchorEl, predecessor});
  const apply = () => {
    if (!draft || disabled || !onChange || !legs.includes(draft.after) || (!draft.id && addingDisabled)) return;
    const {after, kind, place} = draft;
    const next = {id:draft.id || crypto.randomUUID(), after, kind, place:place.trim()};
    if (draft.pickup) next.pickup=draft.pickup;
    if (draft.arrangedBy) next.arrangedBy=draft.arrangedBy;
    const updated = [...draftGroup];
    updated.splice(updated.findIndex(stop => stop.id === draft.predecessor)+1, 0, next);
    const ordered=nodes.flatMap(node => node === after ? updated : group(node));
    onChange(ordered.map(stop=>{
      if (!next.pickup || !stop.pickup || stop.id===next.id) return stop;
      const {pickup,...other}=stop;
      return other;
    }));
    setDraft(null);
  };
  if (!cards.length && !legs.length) return null;
  if (!cards.length && !onChange && !stops.length) return <Typography variant="body2">{t.direct}</Typography>;
  return <>
    {!standaloneSummary && <Box sx={{
      '--route-wide-gutter':'36px',
      '@media (pointer:coarse)':{'--route-wide-gutter':'40px'},
      '--route-gutter':{xs:'6px',sm:'var(--route-wide-gutter)'},
      '--route-columns':Array.from({length:slotCount},()=> 'minmax(0,1fr)').join(' var(--route-gutter) '),
      '--route-inset':'calc('+50/slotCount+'% - var(--route-gutter) * '+((slotCount-1)/(2*slotCount))+')'
    }}>
      <Box data-route-card-grid sx={{display:'grid', gridTemplateColumns:'var(--route-columns)', alignItems:'stretch',rowGap:{xs:.5,sm:0}}}>
        {nodes.map((node,index)=>{
          const title=legs.includes(node) ? t.add+' · '+legName(node) : '';
          return <React.Fragment key={node}>
            <Box sx={{gridColumn:2*slot(index)+1, gridRow:1, display:'grid', minWidth:0}}>
              {cards[index] || <Typography variant="caption" align="center" sx={{minWidth:0,py:1,px:.5,bgcolor:index>=start&&index<=end?'action.selected':'action.hover',color:index>=start&&index<=end?'text.primary':'text.secondary',borderRadius:1,alignContent:'center'}}>{name(node)}</Typography>}
            </Box>
            {carriage&&index===carriageAfter&&<Box data-main-carriage-card sx={{gridColumn:2*(slot(index)+1)+1,gridRow:1,display:'grid',minWidth:0}}>{carriage}</Box>}
            {onChange && legs.includes(node) && !(mode==='SEA'&&node==='ORIGIN_TERMINAL') && <Box sx={{gridColumn:2*slot(index)+2,gridRow:{xs:2,sm:1},alignSelf:'center',justifySelf:'center',display:'flex'}}>
              <Tooltip title={title}><span><IconButton size="small" aria-label={title} aria-haspopup="dialog" data-add-stop={node} disabled={addingDisabled}
                onClick={e => openAdd(e.currentTarget,node,group(node).at(-1)?.id || '')}
                sx={{width:{xs:24,sm:28},height:28,'@media (pointer:coarse)':{width:36,height:36},borderRadius:1,color:'primary.main',bgcolor:'action.hover'}}><Add sx={{fontSize:16}}/></IconButton></span></Tooltip>
            </Box>}
          </React.Fragment>;
        })}
      </Box>
      {track}
    </Box>}
    {legs.map(node => {
      const rows = group(node);
      if (!rows.length) return null;
      return <Box key={node} data-stop-leg={node} sx={{mt:1, pl:1.25, borderLeft:2, borderColor:'divider'}}>
        <Typography variant="caption" color="text.secondary">{legName(node)}</Typography>
        <Stack direction="row" flexWrap="wrap" alignItems="center" useFlexGap gap={.5}>
          {rows.map((stop,i) => <Stack key={stop.id} data-stop-id={stop.id} direction="row" alignItems="center" sx={{maxWidth:'100%'}}>
            <Stack direction="row" alignItems="center" sx={{minWidth:0,maxWidth:'100%',border:1,borderColor:!pickupLocked&&stop.pickup?'primary.main':'divider',borderRadius:1,bgcolor:'background.paper'}}>
              {onChange ? <ButtonBase data-edit-stop aria-label={t.edit+' · '+stopName(stop)} disabled={disabled} onClick={e => openEdit(e.currentTarget,stop,rows[i-1]?.id || '')} sx={{p:.75,minWidth:0,textAlign:'left'}}><Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{stopName(stop)}</Typography></ButtonBase>
                : <Typography variant="caption" sx={{p:.75,overflowWrap:'anywhere'}}>{stopName(stop)}</Typography>}
              {onChange && <IconButton size="small" disabled={disabled} aria-label={t.remove+' · '+stopName(stop)} data-remove-stop onClick={() => onChange(stops.filter(row=>row.id!==stop.id))}><Close sx={{fontSize:15}}/></IconButton>}
            </Stack>
            {onChange && <IconButton size="small" disabled={addingDisabled} aria-label={t.add+' · '+stopName(stop)} data-insert-stop onClick={e => openAdd(e.currentTarget,node,stop.id)}><Add sx={{fontSize:16}}/></IconButton>}
            {!onChange && i<rows.length-1 && <Typography variant="caption" aria-hidden="true" sx={{ml:.5}}>→</Typography>}
          </Stack>)}
        </Stack>
      </Box>;
    })}
    {draft && <Popover open anchorEl={draft.anchorEl} data-stop-form onClose={()=>setDraft(null)}
      anchorOrigin={{vertical:'bottom',horizontal:'center'}} transformOrigin={{vertical:'top',horizontal:'center'}}
      slotProps={{paper:{role:'dialog','aria-labelledby':titleId,sx:{mt:.5,p:2,width:350,maxWidth:'calc(100vw - 32px)'}}}}>
      <Stack component="form" spacing={1.5} onSubmit={event=>{event.preventDefault();event.stopPropagation();apply();}}>
        <Box>
          <Typography id={titleId} variant="subtitle2" fontWeight={650}>{draft.id?t.edit:t.add}</Typography>
          <Typography data-stop-position variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{insertionBetween}</Typography>
        </Box>
        <ToggleButtonGroup data-focus-next="group" fullWidth size="small" exclusive aria-label={t.kind} value={draft.kind}
          onChange={(_event,kind)=>{if(kind)setDraft({...draft,kind});}}>
          {['PACKING_CENTER','CFS','OTHER'].map(kind=><ToggleButton key={kind} data-stop-kind={kind} value={kind} disabled={disabled||mode==='SEA'&&draft.after==='ORIGIN_TERMINAL'&&kind!=='OTHER'}
            sx={{textTransform:'none',lineHeight:1.25}}>{t[kind]}</ToggleButton>)}
        </ToggleButtonGroup>
        <TextField size="small" label={t.place} value={draft.place} disabled={disabled}
          slotProps={{htmlInput:{maxLength:300,'data-stop-place':true}}} onChange={event => setDraft({...draft,place:event.target.value})}/>
        {!pickupLocked && <FormControlLabel sx={{m:0}} control={<Checkbox size="small" checked={draft.pickup==='CUSTOMER_DELIVERS'} disabled={disabled}
          slotProps={{input:{'data-stop-pickup':true}}} onChange={event=>setDraft({...draft,pickup:event.target.checked?'CUSTOMER_DELIVERS':undefined})}/>} label={<Typography variant="body2">{t.pickup}</Typography>}/>}
        <Stack spacing={.5}>
          {draft.showArranger || draft.arrangedBy || (draft.pickup && !pickupLocked)
            ? <><Typography variant="caption" color="text.secondary">{t.arranger}</Typography>
                <ToggleButtonGroup data-focus-next="group" size="small" exclusive fullWidth aria-label={t.arranger} value={draft.arrangedBy||null}
                  onChange={(_,arrangedBy)=>setDraft({...draft,arrangedBy,showArranger:true})}>
                  {['CUSTOMER','FORWARDER'].map(party=><ToggleButton key={party} data-stop-arranger={party} disabled={disabled} value={party} sx={{textTransform:'none'}}>{t[party]}</ToggleButton>)}
                </ToggleButtonGroup></>
            : <Button size="small" data-stop-arranger-options endIcon={<ExpandMore/>} sx={{alignSelf:'flex-start',textTransform:'none'}} onClick={()=>setDraft({...draft,showArranger:true})}>{t.arranger}</Button>}
        </Stack>
        {draft.id && draftGroup.length>0 && <TextField select size="small" data-stop-order label={t.order} value={draft.predecessor}
          slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true}}} disabled={disabled} onChange={event=>setDraft({...draft,predecessor:event.target.value})}>
          <MenuItem value="">{t.first}</MenuItem>
          {draftGroup.map(stop=><MenuItem key={stop.id} value={stop.id}>{languageCode==='ko'?stopName(stop)+' '+t.after:t.after+' '+stopName(stop)}</MenuItem>)}
        </TextField>}
        <Stack direction="row" justifyContent="flex-end" spacing={1}>
          <Button size="small" data-stop-cancel onClick={()=>setDraft(null)}>{t.cancel}</Button>
          <Button type="submit" size="small" data-stop-apply disabled={disabled||mode==='SEA'&&draft.after==='ORIGIN_TERMINAL'&&draft.kind!=='OTHER'} variant="contained">{draft.id?t.apply:t.add}</Button>
        </Stack>
      </Stack>
    </Popover>}
  </>;
}
