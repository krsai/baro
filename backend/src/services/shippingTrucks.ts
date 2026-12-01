import {createHttpError} from '../utils/http';
export function shippingTrucks(value:any){
 if(!Array.isArray(value)||value.length>50||value.some((row:any)=>!row||Array.isArray(row)||typeof row!=='object'||Object.keys(row).some(key=>!['tonnage','count'].includes(key))||typeof row.tonnage!=='string'||!/^\d{1,3}(?:\.\d{1,2})?$/.test(row.tonnage)||Number(row.tonnage)<=0||typeof row.count!=='string'||!/^\d{1,6}$/.test(row.count)||Number(row.count)<=0))throw createHttpError(400,'FREIGHT_INVALID_INPUT');
 return value.map((row:any)=>({tonnage:String(Number(row.tonnage)),count:String(Number(row.count))}));
}
