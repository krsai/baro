import React from 'react';
import { MenuItem, TextField } from '@mui/material';
import { useLanguage } from '../../../context/LanguageContext';

export default function WorkRecordKindSelect({ value, onChange, disabled = false }) {
  const { languageCode } = useLanguage();
  const labels = {
    ko: ['작업 기록 구분', '자체 작업', '외주 작업'],
    en: ['Work record type', 'In-house work', 'Outsourced work'],
    vi: ['Loại nhật ký', 'Công việc nội bộ', 'Công việc gia công'],
  }[languageCode] || ['Work record type', 'In-house work', 'Outsourced work'];
  return <TextField select size="small" label={labels[0]} value={value} disabled={disabled}
    onChange={event => onChange(event.target.value)} sx={{ minWidth: 180 }}>
    <MenuItem value="ALL">{{ ko: "전체", en: "All", vi: "Tất cả" }[languageCode] || "All"}</MenuItem>
    <MenuItem value="EMPLOYEE">{labels[1]}</MenuItem>
    <MenuItem value="OUTSOURCING">{labels[2]}</MenuItem>
  </TextField>;
}
