import DeliveryFields,{DoorLocations,DeliverySchedule} from './DeliveryFields';
import SrAnalysis from './SrAnalysis';
import LocalizedTextField from './LocalizedTextField';
import {shippingCustomerRole} from '../utils/shippingCustomerRole.mjs';
import BusinessPartnerLookupField from './BusinessPartnerLookupField';
import ShippingTradeDirection from './ShippingTradeDirection';
import {formatNumericValue} from '../utils/numericPresentation.mjs';
import useUnitCodes from '../hooks/useUnitCodes';
import ShippingIncotermsField,{ShippingIncotermsSummary} from './ShippingIncotermsField';
import {shippingOperationText} from '../constants/shippingOperations';
import {shippingPartyBlock} from '../utils/shippingPartyContacts.mjs';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import ShippingServicePlan from './ShippingServicePlan';
import {servicePlanText} from '../constants/shippingServicePlan';
import DecimalAmountField from './DecimalAmountField';
import VolumeInput from './VolumeInput';
import {parseVolumeInput} from '../utils/volumeFormula.mjs';
import ShippingLookupInput from './ShippingLookupInput';
import {shippingEnglishText} from '../utils/shippingEnglish.mjs';
import {displayEntityPhone} from '../utils/entityPhone.mjs';
import PageActions from './PageActions';
import Dialog from './AppDialog';
import ShippingRequesterBook from './ShippingRequesterBook';
import RecordDetails from './RecordDetails';

import {sameShippingParty,shippingPartyConflictText} from '../utils/shippingParties.mjs';
import TransportModeSwitch from './TransportModeSwitch';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import ChangeApprovalDialog from './ChangeApprovalDialog';
import FreightRouteScope from './FreightRouteScope';
import {hasNamedOriginPickup,routeLocations,routePatch,routeComplete} from '../utils/shippingRoute.mjs';
import {routeScopeText,routeNodes} from '../constants/freightRouteScope';
import {incotermsForMode,usesIncoterms} from '../utils/shippingIncoterms.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,DialogActions,DialogContent,DialogTitle,Paper,Stack,TextField,ToggleButton,ToggleButtonGroup,Typography} from '@mui/material';
import Alert from "./AppNotice";
import ShippingPresetDialog from './ShippingPresetDialog';
import ShippingLocationField from './ShippingLocationField';
import ShippingCargoRows,{ShippingCargoOptionField,dgClasses} from './ShippingCargoRows';
import {usePageDialogs} from './PageDialogProvider';
import {shippingEditorText} from '../constants/shippingEditor';
import {systemShippingPortText} from '../constants/systemShippingPorts';
import ExpenseLookupField from './ExpenseLookupField';
import SaveButton from './SaveButton';
import ReadOnlyField from './ReadOnlyField';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {useLanguage} from '../context/LanguageContext';
import {freightJobEditorText} from '../constants/freightJobEditor';
const grid={display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'repeat(3,minmax(0,1fr))'},gap:2};
function Section({title,actions,children,sx}){return <Paper variant="outlined" sx={[{p:{xs:1.5,sm:2.5}},sx]}><Box data-section-heading sx={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:1.5,mb:2,flexWrap:'wrap'}}><Typography variant="subtitle1" fontWeight={700}>{title}</Typography>{actions}</Box>{children}</Paper>;}
export function FreightJobDetails({companyCountry,job,workDetails=job.data.workDetails,actualMode=job.mode,actualService=job.service,onEditIncoterms,incotermsEditDisabled=false}){
 const {languageCode}=useLanguage(),e=freightJobEditorText[languageCode]||freightJobEditorText.en,x=shippingEditorText[languageCode]||shippingEditorText.en,d=job.data;
 const requestedService=d.transportService??job.service;
 const booking=workDetails?.containers??d.containers;
 const bookingTotal=booking?.reduce((n,row)=>n+Number(row.count),0);
 const totalLabel=({ko:'총 '+bookingTotal+'대',en:'Total '+bookingTotal,vi:'Tổng '+bookingTotal})[languageCode];
 const currentScope=d.workScope?{...d.workScope,stops:workDetails?.routeStops??d.workScope.stops}:null;
 const item=(label,value)=><Box key={label} sx={{minWidth:0}}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="body2" sx={{overflowWrap:'anywhere',whiteSpace:'pre-wrap'}}>{value||'\u2014'}</Typography></Box>;
 return <Stack spacing={2}>{job.scopeChanged&&<Typography variant="body2" color="primary.main">{(shippingOperationText[languageCode]||shippingOperationText.en).routeChanged}</Typography>}{d.generalCustomer&&<Section title={x.actualRequester}><Box sx={grid}>{item(x.actualRequesterName,d.actualRequesterName)}{item(x.actualRequesterPhone,displayEntityPhone(d.actualRequesterPhone,d.actualRequesterCountry))}{d.actualRequesterAddress&&item(x.savedAddress,d.actualRequesterAddress)}</Box></Section>}<Section title={e.parties}><Box sx={grid}>{['shipper','consignee','notify'].map(role=>item(e[role],shippingPartyBlock(job,role)))}</Box></Section>{(d.pickupScheduledAt||d.deliveryScheduledAt)&&<DeliverySchedule disabled data={d} languageCode={languageCode} road={job.mode==='ROAD'}/>}{(workDetails?.courierRefs??d.courierRefs)?.length>0&&<DeliveryFields disabled rows={workDetails?.courierRefs??d.courierRefs} languageCode={languageCode}/>}{d.workScope?<Section title={e.route} actions={<Stack direction="row" gap={1.5} alignItems="center">{companyCountry&&<ShippingTradeDirection job={job} companyCountry={companyCountry} languageCode={languageCode}/>}{usesIncoterms(job.mode,requestedService)&&<ShippingIncotermsSummary value={d.incoterms} namedPlace={d.incotermsPlace} onEdit={onEditIncoterms} disabled={incotermsEditDisabled} languageCode={languageCode}/>}</Stack>}><FreightRouteScope service={requestedService} incoterms={d.incoterms} namedPlace={d.incotermsPlace} mode={job.mode} value={currentScope} onChange={()=>{}} languageCode={languageCode} disabled readOnly hideIncotermsSummary locations={routeLocations(d,job.mode)} details={d.routeLocationDetails} completed={Object.fromEntries(Object.entries(routeLocations(d,job.mode)).map(([key,value])=>[key,!!value?.trim()]))}/></Section>:null}{d.servicePlan&&<Section title={(servicePlanText[languageCode]||servicePlanText.en).title}><ShippingServicePlan data={d} mode={job.mode} service={job.service} languageCode={languageCode} readOnly/></Section>}<Section title={e.cargoInfo}>
 {job.mode==='SEA'&&d.shipmentType!=='LCL'&&bookingTotal>0&&<Stack direction="row" alignItems="baseline" flexWrap="wrap" gap={1.5} sx={{mb:2}} data-sr-booking-summary>
  <Typography variant="subtitle2">{x.booking}</Typography>
  <Typography variant="subtitle2" color="primary.main">{totalLabel}</Typography>
  <Typography variant="body2">{booking.map(row=>row.size+"' "+row.type+' × '+row.count).join('  +  ')}</Typography>
 </Stack>}
 {job.bookingDifference?.length>0&&<Typography variant="body2" color="warning.main" sx={{mb:2}}>
  {({ko:'B/L 합계가 부킹 수량과 다릅니다. 중복 컨테이너를 확인하세요.',en:'B/L totals differ from the booking. Check for shared containers.',vi:'Tổng B/L khác với đặt chỗ. Kiểm tra container trùng.'})[languageCode]} {job.bookingDifference.map(c=>c.count+' × '+c.size+c.type).join(' + ')}
 </Typography>}
 <Box data-sr-cargo-readonly-summary sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:'minmax(0,2fr) repeat(4,minmax(0,1fr))'},gap:1,alignItems:'start'}}>{['cargo','quantity','unit','weightKg','cbm'].map(key=><TextField key={key} fullWidth size="small" label={key==='cbm'?x.cbm||e.cbm:e[key]} value={['quantity','weightKg','cbm'].includes(key)?formatNumericValue(d[key]):d[key]??'\u2014'} multiline={key==='cargo'} slotProps={{inputLabel:{shrink:true},input:{readOnly:true},htmlInput:{readOnly:true,'aria-label':key==='cbm'?x.cbm||e.cbm:e[key]}}} sx={{minWidth:0,'& input':{textAlign:['quantity','weightKg','cbm'].includes(key)?'right':undefined,fontVariantNumeric:'tabular-nums'},...(key==='cargo'?{gridColumn:{xs:'1 / -1',sm:'auto'}}:{})}}/>)}</Box></Section></Stack>;
}
function EditorShell({embedded,children,...props}){
 return embedded?<Paper variant="outlined" data-testid="shipping-detail-form">{children}</Paper>:<Dialog {...props} slotProps={{paper:{sx:theme=>({[theme.breakpoints.down('sm')]:{width:'100%'}})}}}>{children}</Dialog>;
}
export default function FreightJobEditor({t,options,initial,onClose,onSave,prepareApproval,busy,name,orgId,customerMode=false,saveError,embedded=false,onDirtyChange,onStateChange,title,actions}){
 const {languageCode}=useLanguage(),e=freightJobEditorText[languageCode]||freightJobEditorText.en,r=routeScopeText[languageCode]||routeScopeText.en,x=shippingEditorText[languageCode]||shippingEditorText.en,dialogs=usePageDialogs();
 const normalize=value=>({...value,data:{...(!value.id?{quantity:'0',unit:'PKG',weightKg:'0',cbm:'0',plannedDate:'',shipmentType:value.mode==='SEA'?'FCL':value.mode,workScope:{start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'},notifySameAsConsignee:true,cargoSchemaVersion:1,outOfGauge:false}:{}),...value.data,...(value.service==='EXPRESS'?{transportService:'EXPRESS',workScope:{...value.data.workScope,start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'}}:{}),customerRole:value.data.generalCustomer?null:value.data.customerRole||(value.customerId===value.data.shipperId?'shipper':value.customerId===value.data.consigneeId?'consignee':value.customerId===value.data.notifyId?'notify':value.id?null:'shipper')}});
 const packagingUnits=useUnitCodes('PACKAGING');
 const [baseline,setBaseline]=useState(()=>normalize(initial));
 const [value,commit]=useState(baseline),[failed,setFailed]=useState(''),[partyRole,setPartyRole]=useState(null),[lookupQuery,setLookupQuery]=useState(''),[uncertain,setUncertain]=useState(false),[locationNode,setLocationNode]=useState(null),[requesterHistory,setRequesterHistory]=useState(false);
 const [saving,setSaving]=useState(false);
 const pendingSave=useRef(null),pendingApproval=useRef(null),approvalDialog=useRef(null),locked=busy||saving||uncertain,portText=systemShippingPortText[languageCode]||systemShippingPortText.en;
 const express=value.service==='EXPRESS';
 const doorOnly=express||value.mode==='ROAD';
 const generalCustomer=!customerMode&&value.data.generalCustomer===true;
 const dirty=JSON.stringify(value)!==JSON.stringify(baseline);useUnsavedChanges(dirty||uncertain);
 useEffect(()=>{onDirtyChange?.(dirty||uncertain);},[dirty,uncertain,onDirtyChange]);
 useEffect(()=>()=>onDirtyChange?.(false),[onDirtyChange]);
 useEffect(()=>{onStateChange?.({dirty,saving,uncertain});},[dirty,saving,uncertain,onStateChange]);
 // A sibling section may refresh the job. Keep an unsaved form intact.
 useEffect(()=>{if(embedded&&!dirty&&!uncertain&&initial.version>baseline.version){const next=normalize(initial);setBaseline(next);commit(next);}},[initial,embedded]);
 const setValue=fn=>commit(v=>{const next=fn(v);return next.data.notifySameAsConsignee?{...next,data:{...next.data,notifyId:next.data.consigneeId??null,notifyParty:next.data.consigneeParty??null}}:next;});
 const data=(key,val)=>setValue(v=>({...v,data:{...v.data,[key]:val}}));
 const cargoData=patch=>setValue(v=>({...v,data:{...v.data,shipmentType:v.data.shipmentType||(v.mode==='SEA'?'FCL':v.mode),...patch,cargoSchemaVersion:1,...(v.service==='EXPRESS'?{expressCargoVersion:1}:{})}}));
 const close=async()=>{if(partyRole||locationNode||requesterHistory)return;if(!locked&&(!dirty||await dialogs.confirm(x.discard,{purpose:'discard'})))onClose();};
 const field=(key,type='text',cargo=false)=>key==='cbm'?<VolumeInput label={x.cbm||e.cbm} value={value.data.cbm||''} formula={value.data.cbmFormula||''} quantity={value.data.quantity} languageCode={languageCode} disabled={locked} onChange={cargoData}/>:type==='number'?<DecimalAmountField key={key} fullWidth size="small" name={key} label={x[key]||e[key]||t[key]} value={value.data[key]??''} disabled={locked} required={express&&['weightKg','quantity'].includes(key)} integerOnly={key==='quantity'} maxIntegerDigits={12} decimalScale={4} onValueChange={next=>cargo?cargoData({[key]:next}):data(key,next)}/>:<LocalizedTextField key={key} fullWidth size="small" label={x[key]||e[key]||t[key]} required={express&&['weightKg','unit'].includes(key)} type={type} disabled={locked} value={value.data[key]??''} onChange={ev=>cargo?cargoData({[key]:ev.target.value}):data(key,ev.target.value)} slotProps={{inputLabel:{shrink:type==='date'||undefined},htmlInput:{'aria-label':x[key]||e[key]||t[key],...(key==='unit'?{'data-text-case':'preserve'}:{}),maxLength:key==='cargo'?2000:['origin','destination'].includes(key)?160:key==='dangerousGoodsDetails'?500:1000,...(type==='number'?{min:0,step:'any'}:{})}}}/>;
 const [registeredCustomers,setRegisteredCustomers]=useState(null);
 useEffect(()=>setRegisteredCustomers(null),[orgId,options.customers]);
 const allParties=registeredCustomers||options.customers||[],customer=value.data.customer?.id===value.customerId?value.data.customer:allParties.find(row=>row.id===value.customerId)||null;
 const counterparties=allParties.filter(row=>row.id!==orgId&&row.id!==options.self?.id&&!row.isShippingGeneralCustomer);
 const savedGeneral=allParties.find(row=>row.isShippingGeneralCustomer);
 const generalOption=savedGeneral?{...savedGeneral,code:savedGeneral.code||'EXGC'}:{id:-1,code:'EXGC',isShippingGeneralCustomer:true,name:x.generalCustomer,nameKo:x.generalCustomer,nameVi:x.generalCustomer};
 const customerOptions=value.service==='EXPRESS'?[...counterparties,generalOption]:counterparties;
 const party=role=>{const row=value.data[role+'Party']||(initial.id&&value.data[role]?{name:value.data[role].split('\n')[0]}:allParties.find(row=>row.id===value.data[role+'Id']));return row?{...row,id:value.data[role+'Id']??row.id}:null;};
 const partyConflict=sameShippingParty(party('shipper'),party('consignee')),partyConflictText=shippingPartyConflictText[languageCode]||shippingPartyConflictText.en;
 const displayName=row=>row?.isShippingGeneralCustomer?[x.generalCustomer,value.data.actualRequesterName].filter(Boolean).join(' - '):name(row);
 const resolveGeneralCustomer=async()=>{const row=await requestJSON('/shipping-requests/general-customer'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify({})});setValue(v=>({...v,customerId:row.id,data:{...v.data,customer:{...v.data.customer,id:row.id,isShippingGeneralCustomer:true}}}));return row.id;};
 const openingParty=useRef(false);
 const openParty=async (role,query='')=>{if(locked||openingParty.current)return;openingParty.current=true;try{if(generalCustomer&&!value.customerId)await resolveGeneralCustomer();setLookupQuery(query);setPartyRole(role);}catch{setFailed(t.failed);}finally{openingParty.current=false;}};
 const lookup=(label,rows,current,onChange,required=false,disabled=false,onDirectInput,renderSelected)=>{const CustomerLookup=rows===customerOptions?BusinessPartnerLookupField:ExpenseLookupField;return <CustomerLookup {...(rows===customerOptions?{orgId,loadOptions:async()=>(await requestJSON('/shipping-requests/options'+buildQueryString({orgId}),{skipCache:true})).customers,onOptionsLoaded:setRegisteredCustomers}:{})} renderDetails={row=><RecordDetails fields={['name','address','contactName','phone','email'].map(key=>({key,label:e[key]||x.partyName,value:key==='name'?displayName(row):row[key]}))}/>} renderSelected={renderSelected} onDirectInput={onDirectInput} directInputLabel={x.directParty} label={label} options={rows} value={current} onChange={onChange} required={required} disabled={locked||disabled} languageCode={languageCode} getOptionLabel={displayName} getCode={row=>row.code||''} columns={[{key:'code',label:e.code,value:row=>row.code||''},{key:'name',label:e.name,value:displayName}]}/>;};
 const assignCustomer=(row,role)=>{role=role||shippingCustomerRole(row,value.data.customerRole);if(['shipper','consignee'].includes(role)&&!(value.data.customerRole===(role==='shipper'?'consignee':'shipper')&&row?.id===value.customerId)&&sameShippingParty(row,party(role==='shipper'?'consignee':'shipper'))){setFailed(partyConflictText);return;}if(row?.isShippingGeneralCustomer){setLookupQuery('');setRequesterHistory(true);setValue(v=>({...v,customerId:row.id>0?row.id:null,data:{...v.data,generalCustomer:true,customer:row,customerRole:null,...(v.data.customerRole&&v.data[v.data.customerRole+'Id']===v.customerId?{[v.data.customerRole+'Id']:null,[v.data.customerRole+'Party']:null}:{})}}));return;}setValue(v=>({...v,customerId:row?.id??null,data:{...v.data,...(v.data.customerRole&&v.data.customerRole!==role&&v.data[v.data.customerRole+'Id']===v.customerId?{[v.data.customerRole+'Id']:null,[v.data.customerRole+'Party']:null}:{}),customer:row,generalCustomer:false,customerRole:role,...(role==='notify'?{notifySameAsConsignee:false}:{}),...(role==='forwarder'?{}:{[role+'Id']:row?.id??null,[role+'Party']:row})}}));};
 const assignRequester=(row,role=value.data.actualRequesterRole||'shipper')=>setValue(v=>{
  const oldRole=v.data.actualRequesterRole,next={...v.data,actualRequesterRole:role,customerRole:null,actualRequesterName:row?.name||'',actualRequesterPhone:row?.phone||'',actualRequesterAddress:row?.address||'',actualRequesterCountry:row?.country||''};
  if(oldRole&&oldRole!==role){next[oldRole+'Id']=null;next[oldRole+'Party']=null;}
  if(role==='notify')next.notifySameAsConsignee=false;
  next[role+'Id']=null;next[role+'Party']=row?{name:row.name,phone:row.phone,address:row.address||'',country:row.country||''}:null;
  return {...v,data:next};
 });
 // A customer assigned to a document role can move only by explicit choice.
 const otherRole=partyRole==='shipper'?'consignee':'shipper';
 const canReassign=customer&&!generalCustomer&&partyRole===value.data.customerRole&&['shipper','consignee'].includes(partyRole);
 const customerRoles=canReassign?{
  label:r.customerRole+' \u00b7 '+customer.name,
  choices:[...(!party(otherRole)&&!value.data[otherRole+'Id']&&!value.data[otherRole]?[{id:otherRole,label:e[otherRole]}]:[]),{id:'forwarder',label:'FWDR'}],
 }:null;
 const setParty=(role,row,nextRole)=>{
  if(['shipper','consignee'].includes(role)&&sameShippingParty(row,party(role==='shipper'?'consignee':'shipper'))){setFailed(partyConflictText);return false;}
  const replacing=role===value.data.customerRole&&row?.id!==value.customerId;
  if(generalCustomer?role===value.data.actualRequesterRole:replacing&&(!row||role!==partyRole||!customerRoles?.choices.some(choice=>choice.id===nextRole))){
   setFailed(x.chooseCustomer);return false;
  }
  setValue(v=>({...v,data:{...v.data,
   ...(replacing?{customerRole:nextRole}:{}),
   ...(replacing&&nextRole===otherRole?{[otherRole+'Id']:v.customerId,[otherRole+'Party']:party(role)}:{}),
   ...(role==='notify'?{notifySameAsConsignee:!row}:{}),[role+'Id']:row?.id??null,[role+'Party']:row}}));
  return true;
 };
 const shipment=value.data.shipmentType||(value.mode==='SEA'?'FCL':value.mode);
 const containers=value.data.containers||[{size:'',type:'',count:''}],packages=value.data.packages||[{quantity:'',lengthM:'',widthM:'',heightM:''}];
 const volume=packages.reduce((sum,row)=>sum+Number(row.quantity||0)*Number(row.lengthM||0)*Number(row.widthM||0)*Number(row.heightM||0),0);
 const oogPackages=value.data.oogPackages?.length?value.data.oogPackages:[{quantity:'1',lengthM:'',widthM:'',heightM:''}];
 const positive=v=>/^\d{1,10}(\.\d{1,6})?$/.test(v||'')&&Number(v)>0,whole=v=>/^\d{1,8}$/.test(v||'')&&Number(v)>0;
 const dgValid=!value.data.dangerousGoods||dgClasses.includes(value.data.dgClass)&&/^\d{4}$/.test(value.data.unNumber||'');
 const hsValid=!value.data.hsCode||/^\d{4}(?:\.?\d{2}){0,4}$/.test(value.data.hsCode);
 const oogEligible=containers.some(row=>['OT','FR'].includes(row.type));
 const legacyOog=baseline.data.outOfGauge&&JSON.stringify(baseline.data.containers)===JSON.stringify(value.data.containers);
 const declared=whole(value.data.quantity)&&!!value.data.unit?.trim()&&positive(value.data.weightKg)&&(express||positive(value.data.cbm));
 const containerValid=containers.every(row=>['20','40','45'].includes(row.size)&&['DC','HQ','OT','OH','FR','FH','RF','RH','TK'].includes(row.type)&&whole(row.count))&&(!value.data.outOfGauge||(oogEligible||legacyOog)&&(value.data.oogSchemaVersion===2?!!value.data.oogDetails?.trim():oogPackages.every(row=>whole(row.quantity)&&['lengthM','widthM','heightM'].every(key=>positive(row[key])))));
 const measurementsValid=(value.data.packages||[]).every(row=>whole(row.quantity)&&['lengthM','widthM','heightM'].every(key=>express&&!row[key]||positive(row[key])));
 const packageValid=measurementsValid&&(declared||packages.every(row=>whole(row.quantity)&&['lengthM','widthM','heightM'].every(key=>express&&!row[key]||positive(row[key]))))&&positive(value.data.weightKg)&&volume<1000000000000&&(!express||(!value.data.chargeableWeightKg||positive(value.data.chargeableWeightKg))&&!!value.data.unit?.trim());
 const cargoValid=parseVolumeInput(value.data.cbmFormula||value.data.cbm||'')!==null&&(!value.data.cargoSchemaVersion||!!value.data.cargo?.trim()&&(shipment==='FCL'?containerValid:packageValid)&&dgValid&&hsValid);
 const nodes=routeNodes(value.mode,value.service),scope=value.data.workScope,valid=nodes.indexOf(scope?.start)>=0&&nodes.indexOf(scope?.end)>nodes.indexOf(scope?.start);
 const optionalOrigin=hasNamedOriginPickup(scope);
 const locations=routeLocations(value.data,value.mode),routeReady=routeComplete(value.data,value.mode);
 const displayLocations=Object.fromEntries(Object.entries(locations).map(([node,address])=>[node,[address,node.endsWith('TERMINAL')&&value.mode==='SEA'?value.data.routeLocationDetails?.[node]?.label:null].filter(Boolean).join(' · ')]));
 const routeLabels=express?Object.fromEntries(nodes.map(node=>[node,[value.data.routeLocationDetails?.[node]?.label,locations[node],displayEntityPhone(value.data.routeLocationDetails?.[node]?.phone,value.data.routeLocationDetails?.[node]?.country)].filter(Boolean).join(' · ')])):displayLocations;
 const completed=Object.fromEntries(nodes.map(node=>[node,!!locations[node]?.trim()&&(value.mode!=='SEA'||!node.endsWith('TERMINAL')||!!value.data[node==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode'])]));
 const showTerms=usesIncoterms(value.mode,value.service);
 const incotermsValid=!showTerms||incotermsForMode(value.mode).includes(value.data.incoterms);
 const canSave=incotermsValid&&!partyConflict&&routeReady&&(generalCustomer?!!value.data.actualRequesterRole&&!!value.data.actualRequesterName?.trim()&&!!value.data.actualRequesterPhone?.trim():value.customerId&&value.data.customerRole&&(value.data.customerRole==='forwarder'||value.customerId===value.data[value.data.customerRole+'Id']))&&['shipper','consignee'].every(role=>party(role)?.name?.trim()||value.data[role+'Id']||customerMode&&value.data[role]?.trim())&&valid&&(optionalOrigin||value.data.origin?.trim())&&value.data.destination?.trim()&&cargoValid&&(!customerMode||value.forwarderOrgId);
 const missingFields=[
  !incotermsValid?'Incoterms':null,
  ...(!valid?[r.selectScope]:[scope.start,scope.end].filter(node=>!completed[node]&&!(node==='ORIGIN_DOOR'&&optionalOrigin)).map(node=>value.mode==='AIR'&&node.endsWith('TERMINAL')?r[node==='ORIGIN_TERMINAL'?'originAirport':'destinationAirport']:r[node])),
  !generalCustomer&&(!value.customerId||(!value.data.customerRole||value.data.customerRole!=='forwarder'&&value.customerId!==value.data[value.data.customerRole+'Id']))?r.customerRole:null,
  ...['shipper','consignee'].filter(role=>!(party(role)?.name?.trim()||value.data[role+'Id']||customerMode&&value.data[role]?.trim())).map(role=>e[role]),
  customerMode&&!value.forwarderOrgId?e.forwarderCompany:null,
  generalCustomer&&!value.data.actualRequesterRole?r.customerRole:null,
  generalCustomer&&!value.data.actualRequesterName?.trim()?x.actualRequesterName:null,
  generalCustomer&&!value.data.actualRequesterPhone?.trim()?x.actualRequesterPhone:null
 ].filter(Boolean);
 const saveValidation=partyConflict?partyConflictText:missingFields.length?x.requiredFields+missingFields.join(', '):!cargoValid?x.cargoInvalid:x.routeRequired;
 const submission=()=>{
  const data={...value.data,...(express?{expressCargoVersion:1}:{})};
  if(!express)delete data.courierRefs;
  if(!doorOnly){delete data.pickupScheduledAt;delete data.deliveryScheduledAt;}
  // Keep mode-specific input in the editor for switching back, never transfer it to a door-only job.
  if(!showTerms){
   for(const key of ['incoterms','incotermsPlace']){
    if(initial.id&&!usesIncoterms(initial.mode,initial.service))data[key]=initial.data[key];
    else delete data[key];
   }
  }
  const {srDocuments,...header}=value;return {...header,data};
 };
 const modeField=<TransportModeSwitch label={t.mode} disabled={locked} value={express?'EXPRESS':value.mode==='SEA'?shipment:value.mode} options={[["FCL",x.seaFcl],["LCL",x.seaLcl],["AIR",x.air],["ROAD",x.road],["EXPRESS",e.EXPRESS]]} onChange={selected=>{
  const expressMode=selected==='EXPRESS',mode=expressMode?'AIR':['FCL','LCL'].includes(selected)?'SEA':selected,service=expressMode?'EXPRESS':'GENERAL';
  setValue(v=>{
   const differentMode=v.mode!==mode,dropGeneral=v.data.generalCustomer&&!expressMode;
   const newScope={start:'ORIGIN_DOOR',end:'DESTINATION_DOOR'};
   if(Array.isArray(v.data.workScope?.stops)){
    const anchors=routeNodes(mode,service).slice(0,-1);
    newScope.stops=v.data.workScope.stops.filter(stop=>anchors.includes(stop.after));
   }
   return {...v,mode,service,...(dropGeneral?{customerId:null}:{}),data:{...v.data,...(dropGeneral?{generalCustomer:false,customer:null,customerRole:'shipper'}:{}),
    shipmentType:expressMode?'AIR':selected,transportService:service,expressCargoVersion:expressMode?1:undefined,cargoSchemaVersion:1,outOfGauge:false,
    ...(differentMode?{pickupRequired:false,originPortCode:null,destinationPortCode:null,origin:'',destination:'',routeLocations:{},routeLocationDetails:{}}:{}),
    ...(expressMode||differentMode?{workScope:newScope}:{})}};
  });
 }}/>;




 return <>{!prepareApproval&&<ChangeApprovalDialog ref={approvalDialog} orgId={orgId} languageCode={languageCode}/>}<EditorShell embedded={embedded} open fullWidth maxWidth="lg" onClose={close} data-testid="shipping-editor"><DialogTitle component="div"><Stack direction="row" alignItems="center" justifyContent="space-between" gap={2}><Typography variant="h6">{title||(initial.id?`${t.edit} \u00b7 ${initial.number||''}`:t.new)}</Typography> {!initial.id&&<SrAnalysis key={orgId} job={value} {...{orgId,customerMode,locked,languageCode,setValue}} units={packagingUnits} labels={{...t,...e,...x,incoterms:"Incoterms"}}/>}</Stack></DialogTitle><DialogContent dividers><Stack spacing={2}>
 {failed&&<Alert severity="error">{failed.startsWith(x.requiredFields)||failed===partyConflictText||failed===x.routeRequired||failed===x.confirmedStopsOutside||failed===x.cargoInvalid||failed===(shippingEnglishText[languageCode]||shippingEnglishText.en)||failed===portText.unavailable?failed:saveError||failed}</Alert>}
 <Section title={t.mode} sx={{containerType:'inline-size'}}><Stack data-sr-transport-mode data-focus-next-selector="[data-sr-fcl-booking] input, [data-shipping-basics] input" spacing={2}>{modeField}{shipment==='FCL'&&<Stack data-sr-fcl-booking spacing={2}><Stack spacing={1.5}><Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}><Typography variant="subtitle2">{x.booking}</Typography></Stack> {initial.bookingDifference?.length>0&&!customerMode&&<Stack direction="row" alignItems="center" gap={1}>
 <Typography variant="body2" color="warning.main">{({ko:'B/L 합계 · 중복 컨테이너 확인 후 반영',en:'B/L total · Check for shared containers first',vi:'Tổng B/L · Kiểm tra container trùng trước khi áp dụng'})[languageCode]} {initial.bookingDifference.map(c=>c.count+' × '+c.size+c.type).join(' + ')}</Typography>
 <Button disabled={locked} onClick={()=>cargoData({containers:initial.bookingDifference})}>{({ko:'부킹 수량에 반영',en:'Use for booking',vi:'Dùng cho đặt chỗ'})[languageCode]}</Button>
 </Stack>}<ShippingCargoRows key="containers" rows={containers} containers disabled={locked} t={x} e={e} onChange={rows=>cargoData({containers:rows,outOfGauge:value.data.outOfGauge===true})}/></Stack>{value.data.outOfGauge&&<TextField fullWidth size="small" label={x.oogNote} value={value.data.oogDetails||''} disabled={locked} required slotProps={{htmlInput:{maxLength:2000}}} onChange={ev=>cargoData({oogDetails:ev.target.value})}/>} </Stack>}</Stack></Section>
 <Section title={e.customerAndParties} sx={{containerType:'inline-size'}}><Box data-shipping-basics sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr)','@container (min-width: 520px)':{gridTemplateColumns:'repeat(2,minmax(0,1fr))'},'@container (min-width: 760px)':{gridTemplateColumns:'repeat(3,minmax(0,1fr))'},gap:2,alignItems:'center','& > *':{minWidth:0}}}>
 {customerMode?<ReadOnlyField label={t.customer} value={name(customer)}/>:lookup(t.customer,customerOptions,customer,assignCustomer,true)}
 <ToggleButtonGroup data-focus-next="group" exclusive size="small" disabled={locked||generalCustomer&&!value.data.actualRequesterName} value={generalCustomer?value.data.actualRequesterRole||null:value.data.customerRole} aria-label={r.customerRole} onChange={(_,role)=>{if(role){if(generalCustomer)assignRequester({name:value.data.actualRequesterName,phone:value.data.actualRequesterPhone,address:value.data.actualRequesterAddress,country:value.data.actualRequesterCountry},role);else assignCustomer(customer,role);}}} sx={{width:'100%',minWidth:0,boxSizing:'border-box',display:'grid',height:'auto',minHeight:'var(--ui-control-height)',gridAutoRows:'minmax(calc(var(--ui-control-height) - 6px), auto)',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:.5,'& .MuiToggleButtonGroup-grouped':{m:0,width:'100%',minWidth:0,px:1,whiteSpace:'normal',overflowWrap:'anywhere',lineHeight:1.3,minHeight:0},'& .MuiToggleButtonGroup-grouped:not(:first-of-type)':{ml:0}}}>{(generalCustomer?['shipper','consignee',...(value.data.actualRequesterRole==='notify'?['notify']:[])]:['shipper','consignee','forwarder',...(value.data.customerRole==='notify'?['notify']:[])]).map(role=><ToggleButton key={role} value={role} title={role==='forwarder'?'Forwarder':undefined}>{role==='forwarder'?'FWDR':e[role]}</ToggleButton>)}</ToggleButtonGroup>
 {customerMode?lookup(e.forwarderCompany,options.forwarders||[],(options.forwarders||[]).find(row=>row.id===value.forwarderOrgId),row=>setValue(v=>({...v,forwarderOrgId:row?.id??null})),true,!!initial.id):<ReadOnlyField label={e.forwarderCompany} value={name(options.forwarder)}/>}
 </Box>{requesterHistory&&<ShippingRequesterBook initialQuery={lookupQuery} customerId={value.customerId} resolveCustomer={resolveGeneralCustomer} current={{name:value.data.actualRequesterName,phone:value.data.actualRequesterPhone,address:value.data.actualRequesterAddress,country:value.data.actualRequesterCountry}} orgId={orgId} languageCode={languageCode} onClose={()=>setRequesterHistory(false)} onSelect={row=>assignRequester(row)}/>}
 <Box sx={{mt:2}}>{partyConflict&&<Alert severity="error" sx={{mb:2}}>{partyConflictText}</Alert>}<Box sx={doorOnly?{...grid,gridTemplateColumns:{xs:'1fr',md:'1fr 1fr'}}:grid}>{(doorOnly?['shipper','consignee']:['shipper','consignee','notify']).map(role=>{const selected=party(role);return <Stack key={role} data-testid={'freight-party-'+role} data-focus-next-selector={role==='consignee'&&value.data.notifySameAsConsignee?'[data-route-node]:not(:disabled)':undefined} spacing={1}>
 {generalCustomer&&role===value.data.actualRequesterRole?<ReadOnlyField label={e[role]} value={selected?.name||''}/>:<ShippingLookupInput orgId={orgId} customerId={value.customerId} parties={allParties} fixedPartyId={role===value.data.customerRole?value.customerId:null} excludedParty={['shipper','consignee'].includes(role)?party(role==='shipper'?'consignee':'shipper'):null} label={e[role]} value={selected} required={role!=='notify'} disabled={locked||!value.customerId&&!generalCustomer} searchLabel={e[role]} onChange={row=>setParty(role,row)} onSearch={query=>void openParty(role,query)}/> }
 </Stack>;})}</Box></Box></Section>
{express&&<DeliveryFields languageCode={languageCode} rows={value.data.courierRefs} disabled={locked} onChange={rows=>data('courierRefs',rows)}/>}
 <Section title={e.route} actions={<Box sx={{display:'flex',gap:1.5,flexWrap:'wrap',alignItems:'center'}}><ShippingTradeDirection job={value} companyCountry={(customerMode?options.self:options.forwarder)?.country} languageCode={languageCode}/>{showTerms&&<ShippingIncotermsField required mode={value.mode} value={value.data.incoterms} disabled={locked} onChange={event=>data('incoterms',event.target.value)}/>}</Box>}>{doorOnly&&!scope?.stops?.length&&scope?.start==='ORIGIN_DOOR'&&scope?.end==='DESTINATION_DOOR'?<DoorLocations languageCode={languageCode} road={!express} locations={routeLabels} disabled={locked} onOpen={setLocationNode}/>:<FreightRouteScope key={[initial.id||initial.clientKey,initial.version,value.mode,value.service].join('|')} service={value.service} mode={value.mode} incoterms={value.data.incoterms} namedPlace={value.data.incotermsPlace} value={scope} languageCode={languageCode} disabled={locked} locations={routeLabels} completed={completed} onNodeClick={setLocationNode} onChange={next=>setValue(v=>({...v,data:{...v.data,...routePatch(v.data,v.mode,next),...(next.start!=='ORIGIN_DOOR'?{pickupRequired:false}:{})}}))}/>}{doorOnly&&<DeliverySchedule data={value.data} languageCode={languageCode} road={!express} disabled={locked} onChange={data}/>}{!routeReady&&<Typography variant="caption" color="text.secondary">{x.routeRequired}</Typography>}</Section>
 {locationNode&&<ShippingLocationField locationParty={locationNode==='ORIGIN_DOOR'?party('shipper'):locationNode==='DESTINATION_DOOR'?party('consignee'):undefined} key={locationNode+':'+value.mode} personLabel={express?(locationNode==='ORIGIN_DOOR'?x.senderName:x.receiverName):undefined} resolveCustomer={generalCustomer?resolveGeneralCustomer:undefined} label={value.mode==='ROAD'?r[locationNode==='ORIGIN_DOOR'?'truckOrigin':'truckDestination']:value.mode==='AIR'&&locationNode.endsWith('TERMINAL')?r[locationNode==='ORIGIN_TERMINAL'?'originAirport':'destinationAirport']:r[locationNode]} value={locations[locationNode]} portCode={value.data[locationNode==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']} registeredParty={['ORIGIN_DOOR','DESTINATION_DOOR'].includes(locationNode)?allParties.find(row=>row.id===value.data[(locationNode==='ORIGIN_DOOR'?'shipper':'consignee')+'Id']):null} defaultParty={locationNode==='ORIGIN_DOOR'?party('shipper'):locationNode==='DESTINATION_DOOR'?party('consignee'):null} details={value.data.routeLocationDetails?.[locationNode]} disabled={locked} orgId={orgId} customerId={value.customerId} languageCode={languageCode} allowTerminals={value.mode==='ROAD'} allowPorts={value.mode==='SEA'&&locationNode.endsWith('TERMINAL')} onClose={()=>setLocationNode(null)} onChange={(address,portCode,contact)=>setValue(v=>{const points={...routeLocations(v.data,v.mode),[locationNode]:address};return {...v,data:{...v.data,...routePatch(v.data,v.mode,v.data.workScope,points),...(contact?{routeLocationDetails:{...v.data.routeLocationDetails,[locationNode]:contact}}:{}),...(locationNode.endsWith('TERMINAL')?{[locationNode==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']:portCode}:{})}};})}/>}
 <Section title={e.cargoInfo}><Stack spacing={2}><Box data-sr-cargo-summary sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:express?'repeat(3,minmax(0,1fr))':'minmax(0,2fr) repeat(4,minmax(0,1fr))',lg:express?'minmax(0,2fr) repeat(5,minmax(0,1fr))':undefined},gap:1,alignItems:'start'}}><Box sx={{gridColumn:{xs:'1 / -1',sm:'auto'},minWidth:0}}>{field('cargo','text',true)}</Box>{field('quantity','number',true)}<ShippingCargoOptionField label={e.unit} required={express} disabled={locked} value={value.data.unit||''} options={[...new Set([...packagingUnits,...(value.data.unit?[value.data.unit]:[])])]} onChange={unit=>cargoData({unit})}/>{field('weightKg','number',true)}{field('cbm','number',true)}{express&&field('chargeableWeightKg','number',true)}</Box>
 {!value.data.cargoSchemaVersion&&<Alert severity="info">{x.legacyCargo} {value.data.containerType} {value.data.containerCount}</Alert>}


 {value.data.dangerousGoods&&value.data.dangerousGoodsDetails&&field('dangerousGoodsDetails','text',true)}
 </Stack></Section><TextField size="small" label={t.remark} multiline minRows={5} disabled={locked} value={value.data.remark||''} onChange={ev=>data('remark',ev.target.value)} inputProps={{maxLength:2000}}/>
 </Stack></DialogContent><DialogActions><PageActions secondary={embedded?null:<Button disabled={locked} onClick={close}>{x.close}</Button>} primary={<><SaveButton loading={busy||saving} disabled={busy||saving||!!initial.id&&!dirty&&!uncertain} onClick={async()=>{if(busy||saving)return;if(!canSave){setFailed(saveValidation);return;}setFailed('');pendingSave.current=pendingSave.current||JSON.parse(JSON.stringify(submission()));setSaving(true);try{pendingApproval.current=pendingApproval.current||await (prepareApproval||approvalDialog.current.prepare)({menu:'SHIPPING',operation:initial.id?'UPDATE':'CREATE',sourceKind:initial.id?'shipping':'shippingDraft',sourceId:initial.id||pendingSave.current.clientKey,version:initial.id?pendingSave.current.version:undefined,payload:{entry:customerMode?'CUSTOMER':'FORWARDER',input:pendingSave.current,...(!initial.id&&value.srDocuments?.length?{srDocuments:value.srDocuments}:{})}});if(!pendingApproval.current){pendingSave.current=null;return;}const saved=await onSave(pendingSave.current,pendingApproval.current);if(embedded||initial.id){const next=pendingApproval.current.status==='PENDING'?normalize(initial):normalize({...pendingSave.current,...saved});pendingSave.current=null;pendingApproval.current=null;setBaseline(next);commit(next);setUncertain(false);}}catch(error){const unknown=!isDefinitiveRequestError(error);setUncertain(unknown);if(!unknown)pendingSave.current=null;setFailed(error.message==='SHIPPING_CONFIRMED_STOPS_OUTSIDE_SCOPE'?x.confirmedStopsOutside:error.message==='SHIPPING_ENGLISH_REQUIRED'?(shippingEnglishText[languageCode]||shippingEnglishText.en):error.message==='SHIPPING_PARTIES_OVERLAP'?partyConflictText:error.message==='SHIPPING_ROUTE_REQUIRED'?x.routeRequired:error.message==='SHIPPING_CARGO_INVALID'?x.cargoInvalid:error.message==='SHIPPING_PORT_UNAVAILABLE'?portText.unavailable:t.failed);}finally{setSaving(false);}}}>{uncertain?x.retry:t.save}</SaveButton>{actions}</>}/></DialogActions>
 {partyRole&&<ShippingPresetDialog initialQuery={lookupQuery} key={value.customerId+':'+partyRole} orgId={orgId} customerId={value.customerId} kind="PARTY" title={e[partyRole]} excludedParty={['shipper','consignee'].includes(partyRole)?party(partyRole==='shipper'?'consignee':'shipper'):null} current={party(partyRole)} parties={[...counterparties,...(customerMode&&options.self?[options.self]:[])]} customerRoles={customerRoles} fixedPartyId={!customerRoles&&partyRole===value.data.customerRole?value.customerId:null} languageCode={languageCode} onClose={()=>setPartyRole(null)} onLoad={(row,nextRole)=>setParty(partyRole,row,nextRole)}/>}
 </EditorShell></>;
}
