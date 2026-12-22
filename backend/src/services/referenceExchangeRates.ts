type Snapshot={source:string;sourceUrl:string;date:string;rates:Record<string,string>;stale:boolean};
type Cached={at:number;value:Snapshot};
type Storage={read:()=>Promise<unknown>;write:(value:Cached)=>Promise<void>};
const FRESH=6*3600000,MAX_CACHE=48*3600000,MAX_DATE=7*86400000;
const sources={Frankfurter:'https://frankfurter.dev/','ExchangeRate-API':'https://www.exchangerate-api.com'};
const validDate=(date:any,time:number)=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&Date.parse(date)<=time+86400000&&time-Date.parse(date)<=MAX_DATE;
const validRate=(value:any)=>/^\d+(\.\d{1,12})?$/.test(String(value))&&Number.isFinite(Number(value))&&Number(value)>0;
function validSnapshot(value:any,time:number):value is Snapshot{
 return value&&value.source in sources&&value.sourceUrl===sources[value.source as keyof typeof sources]&&validDate(value.date,time)&&String(value.rates?.USD)==='1'&&['VND','KRW'].every(code=>validRate(value.rates?.[code]));
}
// Only public reference rates are fetched or cached; no company/account data leaves the server.
export function createReferenceRateLoader(fetcher:typeof fetch=fetch,now=()=>Date.now(),storage?:Storage){
 let cache:Cached|undefined,pending:Promise<Snapshot>|undefined,retryAfter=0,restored=false;
 return async function load():Promise<Snapshot>{
  const time=now();
  if(cache&&time-cache.at<FRESH&&validSnapshot(cache.value,time))return cache.value;
  if(pending)return pending;
  const fallback=()=>cache&&time-cache.at<MAX_CACHE&&validSnapshot(cache.value,time)?{...cache.value,stale:true}:null;
  if(time<retryAfter){const value=fallback();if(value)return value;throw new Error('EXCHANGE_RATES_UNAVAILABLE');}
  pending=(async()=>{
   try{
    if(!restored){restored=true;try{const saved=await storage?.read() as Cached;if(saved&&Number.isFinite(saved.at)&&saved.at<=time&&time-saved.at<MAX_CACHE&&validSnapshot(saved.value,time))cache=saved;}catch{/* Lookup remains available if storage is unavailable. */}}
    if(cache&&time-cache.at<FRESH)return cache.value;
    for(const provider of ['Frankfurter','ExchangeRate-API'] as const){
     try{
      const url=provider==='Frankfurter'?'https://api.frankfurter.dev/v2/rates?base=USD&quotes=VND,KRW':'https://open.er-api.com/v6/latest/USD';
      const response=await fetcher(url,{signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw new Error('RATE_HTTP_'+response.status);
      const data:any=await response.json(),rates:Record<string,string>={USD:'1'},dates:string[]=[];
      if(provider==='Frankfurter'){
       if(!Array.isArray(data))throw new Error('RATE_FORMAT');
       for(const quote of ['VND','KRW']){
        const rows=data.filter(row=>row.base==='USD'&&row.quote===quote),row=rows[0];
        if(rows.length!==1||!validRate(row?.rate)||!validDate(row?.date,time))throw new Error('RATE_INVALID');
        rates[quote]=String(row.rate);dates.push(row.date);
       }
      }else{
       if(data?.result!=='success'||data.base_code!=='USD'||String(data.rates?.USD)!=='1'||!Number.isFinite(data.time_last_update_unix)||data.time_last_update_unix*1000>time+86400000)throw new Error('RATE_INVALID');
       dates.push(new Date(data.time_last_update_unix*1000).toISOString().slice(0,10));
       for(const quote of ['VND','KRW'])rates[quote]=String(data.rates?.[quote]);
      }
      const value:Snapshot={source:provider,sourceUrl:sources[provider],date:dates.sort()[0]!,rates,stale:false};
      if(!validSnapshot(value,time))throw new Error('RATE_INVALID');
      cache={at:time,value};retryAfter=0;
      try{await storage?.write(cache);}catch{/* Cache failure must not discard validated rates. */}
      return value;
     }catch{/* Try the independent provider, then a bounded validated cache. */}
    }
    retryAfter=time+60000;const value=fallback();if(value)return value;
    console.warn('[exchange-rates] Both public providers unavailable; no valid cached snapshot.');
    throw new Error('EXCHANGE_RATES_UNAVAILABLE');
   }finally{pending=undefined;}
  })();
  return pending;
 };
}
export const REFERENCE_RATE_CACHE_KEY='PUBLIC_REFERENCE_EXCHANGE_RATES:v1';
const loaders=new WeakMap<object,()=>Promise<Snapshot>>(),memoryLoader=createReferenceRateLoader();
export function loadReferenceExchangeRates(db?:any):Promise<Snapshot>{
 if(!db?.systemSetting)return memoryLoader();
 let load=loaders.get(db);
 if(!load){load=createReferenceRateLoader(fetch,()=>Date.now(),{
  read:async()=> (await db.systemSetting.findUnique({where:{key:REFERENCE_RATE_CACHE_KEY},select:{value:true}}))?.value,
  write:async value=>{await db.systemSetting.upsert({where:{key:REFERENCE_RATE_CACHE_KEY},create:{key:REFERENCE_RATE_CACHE_KEY,value},update:{value}});},
 });loaders.set(db,load);}
 return load();
}
