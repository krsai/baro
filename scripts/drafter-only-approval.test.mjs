import test from 'node:test';
import assert from 'node:assert/strict';
import {isDrafterOnlyApproval} from '../frontend/src/utils/drafterOnlyApproval.mjs';

test('only a complete server-authorized drafter-only line skips the approval step',()=>{
 const empty={complete:true,stages:[],drafter:{id:7},policy:{noApprovalRequired:true}};
 assert.equal(isDrafterOnlyApproval(empty),true);
 const self={...empty,stages:[{employeeId:7}],policy:{autoApproved:true,resolvedStages:[{employeeId:7}]}};
 assert.equal(isDrafterOnlyApproval(self),true);
 assert.equal(isDrafterOnlyApproval({...empty,policy:{exempt:true,exemptionReason:'FINAL_DRAFTER'}}),true);
 for(const preview of [null,{}, {...empty,complete:false},{...empty,stages:undefined},{...empty,policy:{}},{...empty,stages:[{employeeId:8}]},{...self,stages:[{employeeId:null,required:true}]},{...self,stages:[{employeeId:8}]},{...self,policy:{autoApproved:true,resolvedStages:[{employeeId:8}]}},{...self,drafter:null}])assert.equal(isDrafterOnlyApproval(preview),false,JSON.stringify(preview));
});
