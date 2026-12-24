import React, {useRef, useState} from 'react';
import {Box, Button, Checkbox, IconButton, Stack, Tooltip, Typography} from '@mui/material';
import DragIndicator from '@mui/icons-material/DragIndicator';
import ViewColumnOutlined from '@mui/icons-material/ViewColumnOutlined';

const copy = {
  ko: ['목록 편집','열을 체크하고 손잡이로 순서를, 경계선으로 너비를 바꾸세요.','순서 변경','너비','기본값 복원','취소','저장','브라우저 저장 권한을 확인해 주세요.'],
  en: ['Edit columns','Check columns, drag handles to reorder or drag dividers to resize.','Move','Width','Reset columns','Cancel','Save','Check browser storage permissions.'],
  vi: ['Chỉnh sửa cột','Chọn cột, kéo tay nắm để sắp xếp hoặc kéo đường viền để đổi chiều rộng.','Di chuyển','Chiều rộng','Đặt lại','Hủy','Lưu','Hãy kiểm tra quyền lưu trữ của trình duyệt.'],
};

export function useShippingColumns(layout, languageCode) {
  const [drop, setDrop] = useState(null);
  const [state, setState] = useState(null);
  const draft = state?.key === layout.key ? state : null;
  const [title, hint, moveLabel, widthLabel, reset, cancel, save, error] = copy[languageCode] || copy.en;
  const change = items => setState({key:layout.key, items});
  const close = () => setState(null);
  const apply = () => {
    try { layout.save(draft.items); close(); }
    catch { setState({...draft, failed:true}); }
  };
  const move = (id, target) => {
    const next = draft.items.slice();
    const from = next.findIndex(item => item.id === id);
    const to = next.findIndex(item => item.id === target);
    if (from < 0 || to < 0 || from === to) return;
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  return {
    draft, drop,
    button: layout.key && !draft && <Tooltip title={title}>
      <IconButton size="small" aria-label={title} onClick={() => change(layout.items)}><ViewColumnOutlined fontSize="small"/></IconButton>
    </Tooltip>,
    toolbar: draft && <Stack role="group" aria-label={title} direction="row" alignItems="center" spacing={1} useFlexGap flexWrap="wrap" sx={{px:1.5,py:1}}>
      <Typography variant="body2" sx={{flex:'1 1 250px'}} color={draft.failed?'error':'text.secondary'} role="status">{draft.failed?error:hint}</Typography>
      <Button size="small" onClick={() => change(layout.reset())}>{reset}</Button>
      <Button size="small" onClick={close}>{cancel}</Button>
      <Button size="small" variant="contained" onClick={apply}>{save}</Button>
    </Stack>,
    header: (item, label, index, required) => <ColumnControl {...{item, label, moveLabel, widthLabel, required, move, setDrop, drop}}
      neighbor={step => draft.items[index+step]?.id}
      update={patch => change(draft.items.map(column => column.id===item.id ? {...item,...patch} : column))}/>,
  };
}

function ColumnControl({item, label, moveLabel, widthLabel, required, move, setDrop, drop, neighbor, update}) {
  const {id, hidden, width} = item;
  const start = useRef(null);
  const [dragging, setDragging] = useState(false);
  const resize = value => update({width:Math.max(44,Math.min(600,Math.round(value)))});
  const arrows = (event, action) => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    action(event.key==='ArrowLeft'?-1:1);
  };
  return <Stack alignItems="center" spacing={.25} sx={{userSelect:'none'}}>
    <Stack direction="row" alignItems="center">
      <Checkbox size="small" sx={{p:.25}} checked={!hidden} disabled={required}
        inputProps={{'aria-label':label}} onChange={() => update({hidden:!hidden})}/>
      <IconButton size="small" aria-label={moveLabel+' '+label}
        sx={{p:.25,touchAction:'none',cursor:dragging?'grabbing':'grab'}}
        onKeyDown={event => arrows(event,step => move(id,neighbor(step)))}
        onPointerDown={event => {
          if (event.button!==0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
        }}
        onPointerMove={event => {
          if (!dragging) return;
          const table=event.currentTarget.closest('table');
          const bounds=table.parentElement.getBoundingClientRect();
          if (event.clientX<bounds.left+28) table.parentElement.scrollLeft-=20;
          if (event.clientX>bounds.right-130) table.parentElement.scrollLeft+=20;
          const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('th[data-column]');
          setDrop(target && table.contains(target) ? target.dataset.column : null);
        }}
        onLostPointerCapture={() => {setDragging(false); setDrop(null);}}
        onPointerUp={() => {move(id,drop); setDrop(null); setDragging(false);}}><DragIndicator fontSize="small"/></IconButton>
    </Stack>
    <Box component="span" sx={{color:hidden?'text.disabled':'inherit',textDecoration:hidden?'line-through':'none',textAlign:'center'}}>{label}</Box>
    <Box role="separator" tabIndex={0} aria-orientation="vertical" aria-label={label+' '+widthLabel}
      aria-valuemin={44} aria-valuemax={600} aria-valuenow={width}
      onKeyDown={event => arrows(event,step => resize(width+step*8))}
      onPointerDown={event => {
        if (event.button!==0) return;
        start.current={x:event.clientX,width};
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (start.current && event.currentTarget.hasPointerCapture(event.pointerId))
          resize(start.current.width+event.clientX-start.current.x);
      }}
      onLostPointerCapture={() => {start.current=null;}}
      sx={{position:'absolute',right:0,top:0,bottom:0,width:10,cursor:'col-resize',touchAction:'none',
        borderRight:2,borderColor:'divider','&:hover,&:focus-visible':{borderColor:'primary.main'}}}/>
  </Stack>;
}
