export const isWindingUnit=unit=>unit?.categories?.includes('WINDING')||String(unit?.code||'').toLowerCase()==='cone';
export const validWindingLength=value=>typeof value==='string'&&/^\d{1,12}(\.\d{1,4})?$/.test(value)&&Number(value)>0;
const grouped=value=>{const [whole,fraction]=String(value).split('.');return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction?'.'+fraction:'');};
export const windingSpecLabel=(attributes,unitLabel='cone')=>(attributes?.winding?.lengthMeters||attributes?.winding?.length)?`1 ${unitLabel} = ${grouped(attributes.winding.length??attributes.winding.lengthMeters)} ${attributes.winding.unit?.code||'m'}`:'';
// Keep quantity × length exact even above JavaScript's safe integer range.
export function windingTotalMeters(attributes,quantity){
 const length=attributes?.winding?.lengthMeters;
 if(typeof length!=='string'||!/^\d{1,16}(\.\d{1,12})?$/.test(length)||Number(length)<=0||!/^\-?\d+(\.\d{1,4})?$/.test(String(quantity)))return '';
 const parts=value=>{const [whole,fraction='']=String(value).split('.');return {value:BigInt(whole+fraction),scale:fraction.length};};
 const a=parts(length),b=parts(quantity),product=a.value*b.value,negative=product<0n;
 const digits=(negative?-product:product).toString().padStart(a.scale+b.scale+1,'0'),scale=a.scale+b.scale;
 const whole=scale?digits.slice(0,-scale):digits,fraction=scale?digits.slice(-scale).replace(/0+$/,''):'';
 return (negative?'-':'')+grouped(whole)+(fraction?'.'+fraction:'');
}

export const windingUnitLabel=(unit,attributes,fallback='')=>(attributes?.winding?.lengthMeters||attributes?.winding?.length)&&isWindingUnit(unit)?`${unit.code}(${String(attributes.winding.length??attributes.winding.lengthMeters).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')}${attributes.winding.unit?.code||'m'})`:fallback;
