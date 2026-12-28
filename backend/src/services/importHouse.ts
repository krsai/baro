// Match the company-relative sea route in shippingTradeDirection.mjs.
export async function isImportHouse(db:any,orgId:number,job:any,kind:string){
 if(kind!=='HOUSE'||job.mode!=='SEA'||job.service==='EXPRESS')return false;
 const country=(value:unknown)=>typeof value==='string'&&/^[a-z]{2}$/i.test(value.trim())?value.trim().toUpperCase():null;
 const home=country((await db.organization.findUnique({where:{id:orgId},select:{country:true}}))?.country);
 const data={...job.data,...job.data?.workDetails};
 const endpoint=(side:string)=>{
  const code=data[side+'PortCode'],node=side.toUpperCase(),details=data.routeLocationDetails;
  if(/^[A-Z]{2}[A-Z0-9]{3}$/.test(code||''))return code.slice(0,2);
  return country(details?.[node+'_TERMINAL']?.country)||country(details?.[node+'_DOOR']?.country);
 };
 const origin=endpoint('origin');
 return Boolean(home&&origin&&origin!==home&&endpoint('destination')===home);
}
