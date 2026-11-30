import {getPolicyFeatures} from './roleAccessPolicyCore.mjs';
import {SERVICE_FEATURES} from './serviceCompany.mjs';
// Menu availability is defined by development, independently of stored role grants.
export function codeDefinedMenuFeatures(orgType){
 if(orgType==='SERVICE')return [...new Set(SERVICE_FEATURES)];
 if(orgType==='MANUFACTURER')return getPolicyFeatures().filter(feature=>!['FREIGHT','FREIGHT_QUOTATION'].includes(feature));
 if(orgType==='BRAND')return ['STYLE','ORDER','PRODUCTION_STATUS','SHIPPING_REQUEST','PROFILE'];
 return [];
}
