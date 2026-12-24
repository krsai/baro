import NumericTextField from './NumericTextField';
import React, {cloneElement, useMemo, useState} from 'react';
import {Button, Checkbox, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Tooltip, Typography} from '@mui/material';
import ViewColumnOutlined from '@mui/icons-material/ViewColumnOutlined';
import DragIndicator from '@mui/icons-material/DragIndicator';
import {useAuth} from '../context/AuthContext';
import AppDialog from './AppDialog';

const messages = {
  ko: ['목록 편집', '끌거나 ↑ ↓ 키로 순서를 바꾸세요. 너비는 px 단위입니다.', '너비', '기본값 복원', '취소', '저장', '브라우저에 저장하지 못했습니다. 저장 권한을 확인해 주세요.'],
  en: ['Edit columns', 'Drag or use ↑ ↓ to reorder. Widths are in pixels.', 'Width', 'Reset', 'Cancel', 'Save', 'Could not save. Check browser storage permissions.'],
  vi: ['Chỉnh sửa cột', 'Kéo hoặc dùng ↑ ↓ để sắp xếp. Chiều rộng tính bằng px.', 'Chiều rộng', 'Đặt lại', 'Hủy', 'Lưu', 'Không thể lưu. Hãy kiểm tra quyền lưu trữ của trình duyệt.'],
};

function normalize(saved, defaults, required) {
  const remaining = new Set(Object.keys(defaults));
  const items = [];
  for (const item of Array.isArray(saved) ? saved : []) {
    if (!remaining.delete(item?.id)) continue;
    const {id, width, hidden} = item;
    items.push({id, hidden: id !== required && hidden === true,
      width: Number.isInteger(width) && width >= 44 && width <= 600 ? width : defaults[id]});
  }
  return items.concat([...remaining].map(id => ({id, width: defaults[id], hidden: false})));
}

function Editor({items, labels, required, languageCode, reset, save}) {
  const [draft, setDraft] = useState(null);
  const [failed, setFailed] = useState(false);
  const [title, hint, width, restore, cancel, apply, error] = messages[languageCode] || messages.en;
  const close = () => { setDraft(null); setFailed(false); };
  const update = (id, patch) => setDraft(list => list.map(item => item.id === id ? {...item, ...patch} : item));
  const move = (id, target) => {
    const from = draft.findIndex(item => item.id === id);
    if (from < 0 || target < 0 || target >= draft.length) return;
    const next = draft.slice();
    next.splice(target, 0, ...next.splice(from, 1));
    setDraft(next);
  };
  const invalid = value => !Number.isInteger(value) || value < 44 || value > 600;
  return <>
    <Tooltip title={title}><IconButton aria-label={title} onClick={() => setDraft(items)}><ViewColumnOutlined/></IconButton></Tooltip>
    <AppDialog open={!!draft} onClose={close} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{mb:1}}>{hint}</Typography>
        {draft?.map(({id, hidden, width: value}, index) => (
          <Stack key={id} direction="row" alignItems="center" spacing={1} sx={{py:.5}}
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); move(event.dataTransfer.getData('text/plain'), index); }}>
            <IconButton size="small" draggable aria-label={labels[id]} sx={{cursor:'grab'}}
              onDragStart={event => event.dataTransfer.setData('text/plain', id)}
              onKeyDown={event => {
                if (['ArrowUp','ArrowDown'].includes(event.key)) {
                  event.preventDefault();
                  move(id, index + (event.key === 'ArrowUp' ? -1 : 1));
                }
              }}><DragIndicator/></IconButton>
            <Stack component="label" direction="row" alignItems="center" sx={{flex:1,minWidth:0}}>
              <Checkbox size="small" checked={!hidden} disabled={id === required} onChange={() => update(id, {hidden: !hidden})}/>
              <Typography variant="body2" color={hidden ? 'text.disabled' : 'text.primary'}>{labels[id]}</Typography>
            </Stack>
            <NumericTextField size="small" integerOnly allowNegative={false} sx={{width:92}} value={value} error={invalid(value)}
              inputProps={{min:44,max:600,'aria-label':labels[id]+' '+width}}
              onChange={event => update(id, {width:event.target.value === '' ? '' : Number(event.target.value)})}/>
          </Stack>
        ))}
        {failed && <Typography role="alert" color="error">{error}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button sx={{mr:'auto'}} onClick={() => setDraft(reset())}>{restore}</Button>
        <Button onClick={close}>{cancel}</Button>
        <Button variant="contained" disabled={draft?.some(item => invalid(item.width))} onClick={() => {
          try { save(draft); close(); } catch { setFailed(true); }
        }}>{apply}</Button>
      </DialogActions>
    </AppDialog>
  </>;
}

// Only keys supplied by this audience's list can be rendered. Actions stay outside the projection.
export default function useListColumns(list, defaults, required, languageCode) {
  const {activeOrgId, activeProfile, user} = useAuth();
  const identity = activeProfile?.employeeId ?? user?.id ?? activeProfile?.email ?? user?.email;
  const key = list && activeOrgId && identity ? 'baro:columns:v1:'+JSON.stringify([activeOrgId,identity,list]) : null;
  const [revision, setRevision] = useState(0);
  const saved = useMemo(() => {
    try { return key ? JSON.parse(localStorage.getItem(key)) : null; } catch { return null; }
  }, [key, revision]);
  const reset = () => normalize(null, defaults, required);
  const items = normalize(saved, defaults, required);
  const visible = items.filter(item => !item.hidden);
  const customized = items.some(item => item.width !== defaults[item.id]);
  const save = draft => {
    localStorage.setItem(key, JSON.stringify(draft));
    setRevision(value => value + 1);
  };
  return {
    key, items, save, reset, required,
    editor: labels => key && <Editor key={key} {...{items, labels, required, languageCode, reset, save}}/>,
    visible,
    count: visible.length,
    width: visible.reduce((sum,item) => sum + item.width, 0),
    customized,
    cells: (cells, header = false, columns = visible) => columns.map(({id,width,hidden}) => {
      const cell = cells[id];
      const props = hidden ? {sx:{...cell.props.sx,opacity:.35}} : header && customized ? {sx:{...cell.props.sx,width}} : {};
      return cloneElement(cell, {...props,key:id});
    }),
  };
}
