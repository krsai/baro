import React from 'react';
import {IconButton, Tooltip} from '@mui/material';
import SwapHoriz from '@mui/icons-material/SwapHoriz';

export default function ColumnOrderButton({title, onClick}) {
  return <Tooltip title={title}>
    <IconButton size="small" aria-label={title} onClick={onClick}>
      <SwapHoriz fontSize="small"/>
    </IconButton>
  </Tooltip>;
}
