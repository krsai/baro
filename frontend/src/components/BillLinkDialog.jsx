import React, {useState} from 'react';
import {Box, Button, DialogActions, DialogContent, DialogTitle, Stack, Typography} from '@mui/material';
import DragIndicator from '@mui/icons-material/DragIndicator';
import AppDialog from './AppDialog';
import AppNotice from './AppNotice';

const copy = {
  ko: ['HBL을 원하는 MBL 아래로 끌어 놓거나, HBL을 선택한 뒤 연결할 위치를 누르세요. 변경 사항은 즉시 저장됩니다.', '여기에 연결', 'MBL 찾기', '연결된 HBL이 없습니다.', '미연결 HBL이 없습니다.'],
  en: ['Drag an HBL under an MBL or select an HBL and tap a target to save immediately.', 'Drop here', 'Find MBL', 'No linked HBL', 'No unlinked HBLs'],
  vi: ['Kéo HBL vào MBL hoặc chọn HBL rồi nhấn vào vị trí cần liên kết. Thay đổi được lưu ngay.', 'Liên kết tại đây', 'Tìm MBL', 'Chưa có HBL liên kết', 'Không có HBL nào chưa liên kết.'],
};

export default function BillLinkDialog({masters, houses, languageCode, t, air, blocked, error, retry, onClose, onSearch, onRemove, onAssign}) {
  const [selected, select] = useState('');
  const [over, hover] = useState(null);
  const [help, drop, search, empty, noLoose] = (copy[languageCode] || copy.en).map(label =>
    air ? label.replaceAll('HBL','HAWB').replaceAll('MBL','MAWB') : label);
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
    return <Stack key={target} spacing={1} sx={{border:1,borderColor:'divider',borderRadius:1,p:1.5,minWidth:0}}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography fontWeight={700} sx={{overflowWrap:'anywhere'}}>{master ? (air?'MAWB ':'MBL ')+master.number : t.standaloneHouse}</Typography>
        {master && !items.length && <Button size="small" disabled={blocked} onClick={()=>onRemove(master)}>{t.unlink}</Button>}
      </Stack>
      {master?.issuer && <Typography variant="caption" color="text.secondary">{master.issuer}</Typography>}
      {items.map(h => <Button key={h.id} data-link-house={h.id} draggable={!blocked} disabled={blocked}
        aria-pressed={selected===h.id} variant={selected===h.id?'contained':'outlined'}
        startIcon={<DragIndicator/>} sx={{justifyContent:'start',cursor:'grab',overflowWrap:'anywhere'}}
        onDragStart={e=>{select(h.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-house-bl',h.id);}}
        onDragEnd={()=>hover(null)} onClick={()=>select(selected===h.id?'':h.id)}>
        <span>{air?'HAWB':'HBL'} · {h.number}</span>
      </Button>)}
      {!items.length && <Typography variant="body2" color="text.secondary">{master?empty:!houses.length?t.noHouse:noLoose}</Typography>}
      <Button data-link-target={target} aria-disabled={!active}
        onClick={()=>active && move(selected,target)}
        onDragOver={e=>{if(active){e.preventDefault();hover(target);}}}
        onDragLeave={()=>hover(null)}
        onDrop={e=>{e.preventDefault();if(active)move(e.dataTransfer.getData('application/x-house-bl'),target);}}
        sx={{minHeight:52,border:'1px dashed',borderColor:active?'primary.main':'divider',color:active?'primary.main':'text.secondary',
          bgcolor:over===target?'action.selected':'action.hover',cursor:active?'pointer':'default'}}>
        {master?drop:t.unlink}
      </Button>
    </Stack>;
  };
  return <AppDialog open fullWidth maxWidth="md" onClose={()=>{if(!blocked)onClose();}}>
    <DialogTitle>{t.linkMaster}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2}>
        <Typography variant="body2">{help}</Typography>
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'minmax(0,2fr) minmax(0,3fr)'},gap:2,alignItems:'start'}}>
          {group(null,loose)}
          <Stack spacing={1.5} sx={{minWidth:0}}>
            {!masters.length && <Typography color="text.secondary">{t.noMaster}</Typography>}
            {masters.map(m=>group(m,houses.filter(h=>h.masterId===m.id)))}
          </Stack>
        </Box>
      </Stack>
    </DialogContent>
    {error && <AppNotice severity="error">{error}</AppNotice>}
    <DialogActions>
      <Button disabled={blocked} onClick={onSearch}>{search}</Button>
      {retry && <Button onClick={retry}>{t.retry}</Button>}
      <Button variant="contained" disabled={blocked} onClick={onClose}>{t.close}</Button>
    </DialogActions>
  </AppDialog>;
}
