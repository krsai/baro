import {canShowAccountingAlerts} from '../utils/dashboardAccess.mjs';
import {canAccessPath} from '../utils/accessControl';

// The list and acknowledgement APIs enforce the current company's recipients.
// An extra scope request used the same admin/menu gate and could never change it.
export default function useAccountingAlertVisibility(auth){
 const show=canShowAccountingAlerts(auth);
 return {show,showUncoded:show&&canAccessPath('/bank-ledger',auth)};
}
