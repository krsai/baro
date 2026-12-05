// Initial navigation follows the displayed, permitted order. An explicit URL,
// saved value or user selection wins while it remains available. No persistence
// or change callback is performed by resolving a choice.
export function initialChoice(options,{requested,getValue=option=>option?.value??option,isDisabled=option=>option?.disabled===true}={}){
 const enabled=options.filter(option=>!isDisabled(option));
 const match=enabled.find(option=>Object.is(getValue(option),requested));
 return match!==undefined?getValue(match):enabled.length?getValue(enabled[0]):'';
}
