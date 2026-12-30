import React, { useId } from 'react';
import { MenuItem, TextField } from '@mui/material';
import { useLanguage } from '../context/LanguageContext';

const TEXT = {
  ko: { production: '생산 완료', completed: '완료', billed: '청구 완료', paid: '지급 완료', exclude: '제외', include: '포함' },
  en: { production: 'Production Completed', completed: 'Completed', billed: 'Fully Billed', paid: 'Paid', exclude: 'Exclude', include: 'Include' },
  vi: { production: 'Hoàn thành sản xuất', completed: 'Hoàn Thành', billed: 'Đã Lập Đủ Hóa Đơn', paid: 'Đã Thanh Toán', exclude: 'Loại Trừ', include: 'Bao Gồm' },
};

const ASSIGNMENT_LABELS = {
  ko: ['배정 상태', '미완료', '전체', '완료'],
  en: ['Assignment status', 'Incomplete', 'All', 'Completed'],
  vi: ['Trạng thái phân công', 'Chưa hoàn thành', 'Tất cả', 'Hoàn thành'],
};

export function AssignmentStatusFilter({ value, onChange, disabled = false }) {
  const { languageCode } = useLanguage();
  const [title, ...labels] = ASSIGNMENT_LABELS[languageCode] || ASSIGNMENT_LABELS.en;
  return <TextField id={useId()} select size="small" label={title} value={value}
    disabled={disabled} onChange={event => onChange(event.target.value)}>
    {['incomplete', 'all', 'completed'].map((key, index) =>
      <MenuItem key={key} value={key}>{labels[index]}</MenuItem>)}
  </TextField>;
}

// Presentation only: each screen retains its existing completion predicate and default.
export default function CompletionFilter({ include, onChange, kind = 'completed', disabled = false }) {
  const { languageCode } = useLanguage();
  const text = TEXT[languageCode] || TEXT.en;
  const id = useId();
  return <TextField id={id} select size="small" label={text[kind]} value={include ? 'include' : 'exclude'}
    disabled={disabled} onChange={event => onChange(event.target.value === 'include')}>
    <MenuItem value="exclude">{text.exclude}</MenuItem>
    <MenuItem value="include">{text.include}</MenuItem>
  </TextField>;
}
