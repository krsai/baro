import { ui } from '../theme/ui';
import React from 'react';
import { Button, CircularProgress } from '@mui/material';
import { getUiMessage } from '../constants/uiMessages';

const SaveButton = ({
  onClick,
  disabled = false,
  loading = false,
  sx = {},
  children,
  ...rest
}) => {
  const label = children ?? getUiMessage('common.save', 'Save');

  return (
    <Button
      variant="contained"
      disableElevation
      onClick={onClick}
      disabled={disabled || loading}
      sx={{
        minWidth: 88,
        height: ui.control.height,
        px: 1.75,
        textTransform: 'none',
        fontWeight: 700,
        ...sx,
      }}
      {...rest}
      {...(rest.type==='submit'?{component:'button'}:{})}
    >
      {loading ? <CircularProgress size={16} color="inherit" /> : rest.type==='submit'&&(typeof label==='string'||typeof label==='number')?<span data-action-text title={String(label)}>{label}</span>:label}
    </Button>
  );
};

export default SaveButton;
