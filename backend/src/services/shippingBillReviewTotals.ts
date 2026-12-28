import {canonicalBillUnit} from './shippingBillComparison';
const scale=1000000n;
function amount(value:any):bigint|null{
 const text=String(value??'').trim();
 if(!/^\d{1,16}(?:\.\d{1,6})?$/.test(text))return null;
 const [whole,fraction='']=text.split('.');return BigInt(whole!)*scale+BigInt(fraction.padEnd(6,'0'));
}
const format=(value:bigint)=>{const negative=value<0n,absolute=negative?-value:value,fraction=String(absolute%scale).padStart(6,'0').replace(/0+$/,'');return (negative?'-':'')+String(absolute/scale)+(fraction?'.'+fraction:'');};

export function sumBillAmounts(bills:any[],field:string){
 if(!bills.length)return null;
 let total=0n;
 for(const bill of bills){
  const value=amount(bill.data?.[field]);
  if(value===null)return null;
  total+=value;
 }
 return format(total);
}

export function billHouseTotalChecks(bill:any,houses:any[]){
 if(bill.kind!=='MASTER'||!houses.length)return [];
 const checks:any[]=[],documents=houses.map(row=>row.number||row.id);
 for(const field of ['quantity','weightKg','cbm']){
  const values=houses.map(row=>amount(row.data?.[field])),actual=String(bill.data?.[field]??''),master=amount(actual);
  if(!actual.trim()&&values.every(value=>value===null))continue;
  if(field==='quantity'){
   const units=[canonicalBillUnit(bill.data?.unit,bill.data?.quantity),...houses.map(row=>canonicalBillUnit(row.data?.unit,row.data?.quantity))];
   if(units.some(value=>!value)||new Set(units).size!==1){checks.push({field:'unit',source:'HOUSES',expected:[...new Set(houses.map(row=>String(row.data?.unit||'')))].filter(Boolean).join(', '),actual:String(bill.data?.unit||''),coverage:'MIXED_UNITS',documents});continue;}
  }
  if(values.some(value=>value===null)){checks.push({field,source:'HOUSES',expected:'',actual,coverage:'MISSING_VALUE',documents:houses.filter((_,index)=>values[index]===null).map(row=>row.number||row.id)});continue;}
  const total=(values as bigint[]).reduce((sum,value)=>sum+value,0n);
  checks.push({field,source:'HOUSES',expected:format(total),actual,coverage:master===null?'MISSING_MASTER':'REGISTERED',relation:master===null?null:total<master?'LESS':total>master?'GREATER':'EQUAL',documents});
 }
 return checks;
}

export function houseTotalFinding(check:any){
 if(check.relation==='EQUAL')return null;
 const messages=check.coverage==='MIXED_UNITS'?{ko:'포장 단위가 다르거나 없어 수량을 합산하지 않았습니다.',en:'Package units differ or are missing; quantities were not added.',vi:'Đơn vị đóng gói khác nhau hoặc còn thiếu; chưa cộng số lượng.'}:check.coverage==='MISSING_VALUE'?{ko:'표시된 HBL의 값이 없어 합계를 비교하지 못했습니다.',en:'Values are missing from the listed HBLs; the total could not be compared.',vi:'Các HBL được liệt kê còn thiếu giá trị; chưa thể đối chiếu tổng.'}:check.coverage==='MISSING_MASTER'?{ko:'MBL 값이 없어 등록된 HBL 합계와 비교하지 못했습니다.',en:'The MBL value is missing; it could not be compared with registered HBL totals.',vi:'MBL còn thiếu giá trị; chưa thể đối chiếu với tổng HBL đã đăng ký.'}:check.relation==='LESS'?{ko:'현재 등록된 HBL 합계가 MBL보다 작습니다. 추가 HBL 또는 원본 값을 확인해 주세요.',en:'The registered HBL total is below the MBL. Check for additional HBLs or verify the source values.',vi:'Tổng HBL đã đăng ký nhỏ hơn MBL. Vui lòng kiểm tra HBL bổ sung hoặc giá trị gốc.'}:{ko:'등록된 HBL 합계가 MBL보다 큽니다. 연결된 HBL과 원본 값을 확인해 주세요.',en:'The registered HBL total exceeds the MBL. Check the linked HBLs and source values.',vi:'Tổng HBL đã đăng ký lớn hơn MBL. Vui lòng kiểm tra HBL liên kết và giá trị gốc.'};
 return {...check,severity:check.relation==='GREATER'?'WARNING':'INFO',messages};
}
