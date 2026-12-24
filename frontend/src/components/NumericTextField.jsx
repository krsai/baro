import LocalizedTextField from './LocalizedTextField';
import React from 'react';
import DecimalAmountField from './DecimalAmountField';

// Existing field handlers receive the original ungrouped value, including an
// unfinished decimal. The DOM remains formatted; viewing never emits a change.
function rawEvent(event,value){
 const target=new Proxy(event.target,{get(input,key){const result=key==='value'?value:Reflect.get(input,key,input);return typeof result==='function'?result.bind(input):result;},set(input,key,next){return Reflect.set(input,key,next,input);}});
 return new Proxy(event,{get(source,key){if(key==='target'||key==='currentTarget')return target;const result=Reflect.get(source,key,source);return typeof result==='function'?result.bind(source):result;}});
}

export default function NumericTextField({numeric=true,type,onChange,onBlur,onFocus,onKeyDown,allowNegative=true,inputProps,integerOnly,...props}){
 if(!numeric)return <LocalizedTextField {...props} inputProps={inputProps} type={type} onChange={onChange} onBlur={onBlur} onFocus={onFocus} onKeyDown={onKeyDown}/>;
 const handler=callback=>callback?event=>callback(rawEvent(event,event.target.value.replace(/,/g,''))):undefined;
 return <DecimalAmountField {...props} inputProps={{...inputProps,pattern:undefined}} integerOnly={integerOnly??(inputProps?.inputMode==='numeric'||props.inputMode==='numeric'||props.slotProps?.htmlInput?.inputMode==='numeric')} type="text" allowNegative={allowNegative} onValueChange={(value,event)=>onChange?.(rawEvent(event,value))} onBlur={handler(onBlur)} onFocus={handler(onFocus)} onKeyDown={handler(onKeyDown)}/>;
}
