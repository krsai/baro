import React from 'react';
import {TextField} from '@mui/material';
import LocalizedDateField from './LocalizedDateField';

// Dynamic forms share one field definition for text and ISO date values.
export default function LocalizedTextField({type, ...props}) {
  if (type !== 'date' && type !== 'datetime-local') return <TextField type={type} {...props}/>;
  const {multiline, minRows, maxRows, select, children, ...dateProps} = props;
  return <LocalizedDateField type={type} {...dateProps}/>;
}
