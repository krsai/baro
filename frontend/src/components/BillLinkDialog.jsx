import React, {useState} from 'react';
import {Box, Button, DialogActions, DialogContent, DialogTitle, Stack, Typography} from '@mui/material';
import DragIndicator from '@mui/icons-material/DragIndicator';
import AppDialog from './AppDialog';
import AppNotice from './AppNotice';

const copy = {
  ko: ['여기에 연결', '미연결'],
  en: ['Drop here', 'Unlinked'],
  vi: ['Liên kết tại đây', 'Chưa liên kết'],
};

export default function BillLinkDialog({masters, houses, languageCode, t, air, blocked, error, retry, onClose, onRemove, onAssign}) {
  const [selected, select] = useState('');
  const [over, hover] = useState(null);
  const [drop, unlinked] = copy[languageCode] || copy.en;
  const masterLabel = air ? 'MAWB' : 'Master BL';
  const houseLabel = air ? 'HAWB' : 'House BL';
  const current = houses.find(h => h.id === selected);
  const loose = houses.filter(h => !masters.some(m => m.id === h.masterId));
  const move = (id, target) => {
    hover(null);
    const house = houses.find(h => h.id === id);
    if (blocked || !house || (house.masterId || '') === target) return;
    select('');
    onAssign(house, target);
  };
  const group = (master, items) => {
    const target = master?.id || '';
    const active = current && (current.masterId || '') !== target && !blocked;
    return <Stack key={target} data-link-group={target} sx={{border:1,borderColor:'divider',borderRadius:1,minWidth:0,overflow:'hidden'}}>
      <Stack direction="row" alignItems="center" gap={1} sx={{px:1.5,py:1,bgcolor:master?'action.selected':'action.hover',minHeight:44}}>
        <Typography noWrap title={master?.number} fontWeight={700} sx={{minWidth:0,flexShrink:0,maxWidth:master?.issuer?'58%':'75%'}}>
          {master ? masterLabel+' '+master.number : unlinked}
        </Typography>
        {master?.issuer && <Typography noWrap title={master.issuer} variant="body2" color="text.secondary" sx={{minWidth:0}}>{master.issuer}</Typography>}
        <Typography variant="caption" color="text.secondary" sx={{ml:'auto',whiteSpace:'nowrap'}}><Box component="span" sx={{display:master?{xs:'none',sm:'inline'}:'inline'}}>{houseLabel} </Box>({items.length})</Typography>
      </Stack>
      <Stack gap={1} sx={{p:1.5}}>
      {items.map((h,index) => <Box key={h.id} sx={master?{
        position:'relative',pl:3,
        '&::before':{content:'""',position:'absolute',left:6,top:index?-8:-12,bottom:index===items.length-1?'50%':0,borderLeft:2,borderColor:'primary.light'},
        '&::after':{content:'""',position:'absolute',left:6,top:'50%',right:'calc(100% - 24px)',borderTop:2,borderColor:'primary.light'},
      }:undefined}>
      <Button fullWidth data-link-house={h.id} draggable={!blocked} disabled={blocked}
        aria-pressed={selected===h.id} variant={selected===h.id?'contained':'outlined'}
        startIcon={<DragIndicator/>} sx={{justifyContent:'start',cursor:'grab',overflowWrap:'anywhere'}}
        onDragStart={e=>{select(h.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-house-bl',h.id);}}
        onDragEnd={()=>hover(null)} onClick={()=>select(selected===h.id?'':h.id)}>
        <span>{houseLabel} · {h.number}</span>
      </Button>
      </Box>)}
      {master && !items.length && <Button size="small" disabled={blocked} onClick={()=>onRemove(master)}>{t.unlink}</Button>}
      <Button data-link-target={target} aria-disabled={!active}
        onClick={()=>active && move(selected,target)}
        onDragOver={e=>{if(active){e.preventDefault();hover(target);}}}
        onDragLeave={()=>hover(null)}
        onDrop={e=>{e.preventDefault();if(active)move(e.dataTransfer.getData('application/x-house-bl'),target);}}
        sx={{minHeight:40,border:'1px dashed',borderColor:active?'primary.main':'divider',color:active?'primary.main':'text.secondary',
          bgcolor:over===target?'action.selected':'action.hover',cursor:active?'pointer':'default'}}>
        {master?drop:t.unlink}
      </Button>
      </Stack>
    </Stack>;
  };
  return <AppDialog open fullWidth maxWidth="md" onClose={()=>{if(!blocked)onClose();}}>
    <DialogTitle>{t.linkMaster}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2}>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'minmax(0,2fr) minmax(0,1fr)'},alignItems:'start',gap:2}}>
          <Stack spacing={1.5} sx={{minWidth:0}}>
            {!masters.length && <Typography color="text.secondary">{t.noMaster.replace('MBL',masterLabel)}</Typography>}
            {masters.map(m=>group(m,houses.filter(h=>h.masterId===m.id)))}
          </Stack>
          {group(null,loose)}
        </Box>
      </Stack>
    </DialogContent>
    {error && <AppNotice severity="error">{error}</AppNotice>}
    <DialogActions>
      {retry && <Button onClick={retry}>{t.retry}</Button>}
      <Button variant="contained" disabled={blocked} onClick={onClose}>{t.close}</Button>
    </DialogActions>
  </AppDialog>;
}
