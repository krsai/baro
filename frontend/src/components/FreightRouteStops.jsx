import React, {Children, useId, useState} from 'react';
import {Box, Button, ButtonBase, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, TextField, Tooltip, Typography} from '@mui/material';
import Add from '@mui/icons-material/Add';
import Close from '@mui/icons-material/Close';
import AppDialog from './AppDialog';
import {routeNodes, routeScopeText} from '../constants/freightRouteScope';

const labels = {
  ko: {add:'경유지 추가', edit:'경유지 수정', remove:'경유지 삭제', kind:'경유지 유형', place:'시설명 또는 주소 (선택)', order:'위치', first:'이 구간의 첫 경유지', after:'다음', apply:'적용', cancel:'취소', direct:'직행', PACKING_CENTER:'포장센터', CFS:'CFS', OTHER:'기타 장소'},
  en: {add:'Add stop', edit:'Edit stop', remove:'Remove stop', kind:'Stop type', place:'Facility or address (optional)', order:'Position', first:'First stop on this leg', after:'After', apply:'Apply', cancel:'Cancel', direct:'Direct', PACKING_CENTER:'Packing center', CFS:'CFS', OTHER:'Other location'},
  vi: {add:'Thêm điểm dừng', edit:'Sửa điểm dừng', remove:'Xóa điểm dừng', kind:'Loại điểm dừng', place:'Tên cơ sở hoặc địa chỉ (tùy chọn)', order:'Vị trí', first:'Điểm đầu tiên trên chặng này', after:'Sau', apply:'Áp dụng', cancel:'Hủy', direct:'Đi thẳng', PACKING_CENTER:'Trung tâm đóng gói', CFS:'CFS', OTHER:'Địa điểm khác'},
};

export function routeStopLabel(stop,languageCode) {
  const kind=(labels[languageCode]||labels.en)[stop.kind];
  return stop.place ? kind+' · '+stop.place : kind;
}

export default function FreightRouteStops({mode, service, scope, stops=[], maxStops=50, languageCode, disabled=false, onChange, children, track}) {
  const [draft, setDraft] = useState(null);
  const titleId = useId();
  const t = labels[languageCode] || labels.en;
  const r = routeScopeText[languageCode] || routeScopeText.en;
  const nodes = routeNodes(mode, service);
  const start = nodes.indexOf(scope?.start), end = nodes.indexOf(scope?.end);
  const standaloneSummary = !children && !onChange;
  const legs = standaloneSummary ? nodes.slice(0,-1) : start >= 0 && end > start ? nodes.slice(start, end) : [];
  const cards = Children.toArray(children);
  const name = node => mode === 'ROAD' ? r[node === 'ORIGIN_DOOR' ? 'truckOrigin' : 'truckDestination']
    : mode === 'AIR' && node.endsWith('TERMINAL') ? r[node === 'ORIGIN_TERMINAL' ? 'originAirport' : 'destinationAirport'] : r[node];
  const legName = node => name(node)+' → '+name(nodes[nodes.indexOf(node)+1]);
  const stopName = stop => routeStopLabel(stop,languageCode);
  const addingDisabled = disabled || stops.length >= maxStops;
  const group = node => stops.filter(stop => stop.after === node);
  const draftGroup = draft ? group(draft.after).filter(stop => stop.id !== draft.id) : [];
  const openAdd = (after, predecessor) => setDraft({after, predecessor, kind:'PACKING_CENTER', place:''});
  const openEdit = (stop, predecessor) => setDraft({...stop, predecessor});
  const apply = () => {
    if (!draft || disabled || !onChange || !legs.includes(draft.after) || (!draft.id && addingDisabled)) return;
    const {after, kind, place} = draft;
    const next = {id:draft.id || crypto.randomUUID(), after, kind, place:place.trim()};
    const updated = [...draftGroup];
    updated.splice(updated.findIndex(stop => stop.id === draft.predecessor)+1, 0, next);
    onChange(nodes.flatMap(node => node === after ? updated : group(node)));
    setDraft(null);
  };
  if (!cards.length && !legs.length) return null;
  if (!cards.length && !onChange && !stops.length) return <Typography variant="body2">{t.direct}</Typography>;
  return <>
    {!standaloneSummary && <Box sx={{position:'relative'}}>
      <Box sx={{display:'grid', gridTemplateColumns:'repeat('+nodes.length+', minmax(0, 1fr))', gap:{xs:1, sm:2}}}>
        {cards.length ? cards : nodes.map((node,index) => <Typography key={node} variant="caption" align="center" sx={{minWidth:0, py:1, px:1, bgcolor:index>=start&&index<=end?'action.selected':'action.hover', color:index>=start&&index<=end?'text.primary':'text.secondary', borderRadius:1, alignContent:'center'}}>{name(node)}</Typography>)}
      </Box>
      {onChange && legs.map(node => {
        const title = t.add+' · '+legName(node);
        return <Tooltip key={node} title={title}>
          <IconButton size="small" aria-label={title} data-add-stop={node} disabled={addingDisabled}
            onClick={() => openAdd(node, group(node).at(-1)?.id || '')}
            sx={{position:'absolute', left:((nodes.indexOf(node)+1)*100/nodes.length)+'%', top:'50%', transform:'translate(-50%, -50%)', width:24, height:24, border:1, borderColor:'divider', bgcolor:'background.paper', color:'primary.main', '&:hover':{bgcolor:'background.paper',borderColor:'primary.main'}}}><Add sx={{fontSize:16}}/></IconButton>
        </Tooltip>;
      })}
    </Box>}
    {track}
    {legs.map(node => {
      const rows = group(node);
      if (!rows.length) return null;
      return <Box key={node} data-stop-leg={node} sx={{mt:1, pl:1.25, borderLeft:2, borderColor:'divider'}}>
        <Typography variant="caption" color="text.secondary">{legName(node)}</Typography>
        <Stack direction="row" flexWrap="wrap" alignItems="center" useFlexGap gap={.5}>
          {rows.map((stop,i) => <Stack key={stop.id} data-stop-id={stop.id} direction="row" alignItems="center" sx={{maxWidth:'100%'}}>
            <Stack direction="row" alignItems="center" sx={{minWidth:0,maxWidth:'100%',border:1,borderColor:'divider',borderRadius:1,bgcolor:'background.paper'}}>
              {onChange ? <ButtonBase data-edit-stop aria-label={t.edit+' · '+stopName(stop)} disabled={disabled} onClick={() => openEdit(stop, rows[i-1]?.id || '')} sx={{p:.75,minWidth:0,textAlign:'left'}}><Typography variant="caption" sx={{overflowWrap:'anywhere'}}>{stopName(stop)}</Typography></ButtonBase>
                : <Typography variant="caption" sx={{p:.75,overflowWrap:'anywhere'}}>{stopName(stop)}</Typography>}
              {onChange && <IconButton size="small" disabled={disabled} aria-label={t.remove+' · '+stopName(stop)} data-remove-stop onClick={() => onChange(stops.filter(row=>row.id!==stop.id))}><Close sx={{fontSize:15}}/></IconButton>}
            </Stack>
            {onChange && <IconButton size="small" disabled={addingDisabled} aria-label={t.add+' · '+stopName(stop)} data-insert-stop onClick={() => openAdd(node,stop.id)}><Add sx={{fontSize:16}}/></IconButton>}
            {!onChange && i<rows.length-1 && <Typography variant="caption" aria-hidden="true" sx={{ml:.5}}>→</Typography>}
          </Stack>)}
        </Stack>
      </Box>;
    })}
    {draft && <AppDialog open maxWidth="xs" fullWidth data-stop-form aria-labelledby={titleId} onClose={() => setDraft(null)}>
      <DialogTitle id={titleId}>{draft.id ? t.edit : t.add}</DialogTitle>
      <DialogContent><Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">{legName(draft.after)}</Typography>
        <TextField select size="small" data-stop-kind label={t.kind} value={draft.kind} disabled={disabled} onChange={event => setDraft({...draft,kind:event.target.value})}>{['PACKING_CENTER','CFS','OTHER'].map(kind=><MenuItem key={kind} value={kind}>{t[kind]}</MenuItem>)}</TextField>
        {draftGroup.length>0 && <TextField select size="small" data-stop-order label={t.order} value={draft.predecessor} slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true}}} disabled={disabled} onChange={event => setDraft({...draft,predecessor:event.target.value})}>
          <MenuItem value="">{t.first}</MenuItem>
          {draftGroup.map(stop=><MenuItem key={stop.id} value={stop.id}>{languageCode==='ko'?stopName(stop)+' '+t.after:t.after+' '+stopName(stop)}</MenuItem>)}
        </TextField>}
        <TextField size="small" label={t.place} value={draft.place} disabled={disabled} slotProps={{htmlInput:{maxLength:300,'data-stop-place':true}}} onChange={event => setDraft({...draft,place:event.target.value})}/>
      </Stack></DialogContent>
      <DialogActions><Button data-stop-cancel onClick={() => setDraft(null)}>{t.cancel}</Button><Button data-stop-apply disabled={disabled} variant="contained" onClick={apply}>{t.apply}</Button></DialogActions>
    </AppDialog>}
  </>;
}
