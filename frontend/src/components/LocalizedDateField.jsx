import React from 'react';
import CustomDatePicker from './CustomDatePicker';

// Keep the existing date field's ISO string and change-event contract.
export default function LocalizedDateField({value, onChange, name, type, inputProps, InputProps, InputLabelProps, slotProps, ...props}) {
  const withTime = type === 'datetime-local';
  const htmlInput = {...inputProps, ...slotProps?.htmlInput};
  return <CustomDatePicker
    {...props}
    name={name}
    value={value}
    withTime={withTime}
    allowEmpty
    minDate={htmlInput.min}
    maxDate={htmlInput.max}
    readOnly={InputProps?.readOnly || slotProps?.input?.readOnly}
    onChange={(date, context) => {
      if (date === null || (date.isValid() && !context?.validationError)) {
        const target = {name, value: date ? date.format(withTime ? 'YYYY-MM-DDTHH:mm' : 'YYYY-MM-DD') : ''};
        onChange?.({target, currentTarget: target});
      }
    }}
    slotProps={{...slotProps, textField: {...props, inputProps: htmlInput, InputLabelProps: slotProps?.inputLabel ?? InputLabelProps, ...slotProps?.textField}}}
  />;
}
