import dayjs from 'dayjs';
import {todayDateKey} from './dateKey.mjs';
export function shipmentHistoryMonth(now=new Date()){
 const date=dayjs(todayDateKey('Asia/Ho_Chi_Minh',now));
 return {from:date.startOf('month'),to:date.endOf('month')};
}
// Summarize distinct stored items only. Detail retains every original line.
export function shipmentHistoryItems(lines=[]){
 const items=new Map();
 for(const line of lines){const style=line.style||{},key=style.id??style.code??style.name??line.itemId;if(!items.has(key))items.set(key,style);}
 return [...items.values()];
}
