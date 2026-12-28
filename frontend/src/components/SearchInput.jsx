import React from 'react';
import { TextField, InputAdornment, IconButton } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import { getUiMessage } from '../constants/uiMessages';
import { ui } from '../theme/ui';

const SearchInput = ({ value, onChange, placeholder, sx, inputProps = {}, slotProps = {}, ...props }) => {
  const resolvedPlaceholder = placeholder ?? getUiMessage('common.search', 'Search...');

  return (
    <TextField
      data-text-case="preserve"
      value={value}
      onChange={onChange}
      placeholder={resolvedPlaceholder}
      size="small"
      variant="outlined"
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchIcon color="action" />
          </InputAdornment>
        ),
        endAdornment: value ? (
          <InputAdornment position="end">
            <IconButton
              size="small"
              disabled={props.disabled}
              aria-label={getUiMessage('common.clearSearch', 'Clear search')}
              type="button"
              onMouseDown={event=>event.preventDefault()}
              onClick={event=>{
                event.currentTarget.closest('.MuiInputBase-root')?.querySelector('input')?.focus();
                onChange?.({target:{value:''}});
              }}
              edge="end"
            >
              <ClearIcon fontSize="small" />
            </IconButton>
          </InputAdornment>
        ) : null,
      }}
      sx={{
        width: { xs: '100%', sm: ui.search.inputWidth },
        '& .MuiOutlinedInput-root': {
          minHeight: 'var(--ui-control-height, 36px)',
          borderRadius: 1,
          backgroundColor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          '&:hover': { borderColor: 'text.disabled' },
          '&.Mui-focused': { borderColor: 'primary.main' },
          '& .MuiOutlinedInput-notchedOutline': { border: 0 },
        },
        ...sx,
        maxWidth: '100%',
      }}
      slotProps={{...slotProps,htmlInput:state=>{const merged={...inputProps,...(typeof slotProps.htmlInput==='function'?slotProps.htmlInput(state):slotProps.htmlInput)};return {...merged,'aria-label':merged['aria-label']||props.label||resolvedPlaceholder};}}}
      {...props}
    />
  );
};

export default SearchInput;
