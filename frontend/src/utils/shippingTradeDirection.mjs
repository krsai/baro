const country=value=>typeof value==='string'&&/^[A-Z]{2}$/.test(value.trim().toUpperCase())?value.trim().toUpperCase():null;

// Company-relative presentation only. Never rewrite jobType or document snapshots.
export function isImportHouse(job,companyCountry,kind){
 return kind==='HOUSE'&&job?.mode==='SEA'&&job.service!=='EXPRESS'&&shippingTradeDirection(job,companyCountry)==='IMPORT';
}

export function isExportHouse(job,companyCountry,kind){
 return kind==='HOUSE'&&job?.mode==='SEA'&&job.service!=='EXPRESS'&&shippingTradeDirection(job,companyCountry)==='EXPORT';
}

export function shippingTradeDirection(job,companyCountry){
 const home=country(companyCountry),data={...job?.data,...job?.data?.workDetails};
 const endpoint=side=>{
  const node=side==='origin'?'ORIGIN':'DESTINATION';
  // Sea ports describe the international leg even when our work starts/ends at a door.
  const code=data[side+'PortCode'];
  if(job?.mode==='SEA'&&/^[A-Z]{2}[A-Z0-9]{3}$/.test(code||''))return code.slice(0,2);
  const details=data.routeLocationDetails||{};
  const terminal=country(details[node+'_TERMINAL']?.country),door=country(details[node+'_DOOR']?.country);
  return job?.mode==='ROAD'?door:terminal||door;
 };
 const origin=endpoint('origin'),destination=endpoint('destination');
 if(!home||!origin||!destination)return 'UNCONFIRMED';
 if(origin===home&&destination===home)return 'DOMESTIC';
 if(origin===home)return 'EXPORT';
 if(destination===home)return 'IMPORT';
 return 'CROSS_TRADE';
}

export const shippingTradeDirectionText={
 ko:{title:'수출입 구분',IMPORT:'수입',EXPORT:'수출',DOMESTIC:'국내 운송',CROSS_TRADE:'삼국간 운송',UNCONFIRMED:'미정'},
 en:{title:'Trade direction',IMPORT:'Import',EXPORT:'Export',DOMESTIC:'Domestic',CROSS_TRADE:'Cross trade',UNCONFIRMED:'Unconfirmed'},
 vi:{title:'Loại xuất nhập khẩu',IMPORT:'Nhập khẩu',EXPORT:'Xuất khẩu',DOMESTIC:'Nội địa',CROSS_TRADE:'Vận chuyển nước thứ ba',UNCONFIRMED:'Chưa xác định'},
};
