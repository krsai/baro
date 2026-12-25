import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('salary settings use current values while production rates retain manual boundaries',()=>{
 const salary=readFileSync('backend/src/employees/salarySystem.routes.ts','utf8');
 const factory=readFileSync('backend/src/factories/factory.routes.ts','utf8');
 assert.doesNotMatch(salary,/salarySystemVersion|salary-system\/versions|version-boundaries/);
 assert.doesNotMatch(salary,/effectiveMonth: null/);
 assert.doesNotMatch(salary,/req.body\?\.effectiveMonth/);
 const factorySave=factory.slice(factory.indexOf('factoryRouter.post("/factories"'),factory.indexOf('production-allowance-version-boundaries'));
 assert.doesNotMatch(factorySave,/newVersionEffectiveMonth|productionAllowanceEffectiveMonthChanged|factoryProductionAllowanceRate.update\(/);
 assert.equal((factorySave.match(/effectiveMonth: null/g)||[]).length,2);
 for(const path of ['frontend/src/pages/App/SalarySystem.jsx','frontend/src/pages/App/organization/factoryDetail/FactoryDetail.jsx']) {
  assert.doesNotMatch(readFileSync(path,'utf8'),/VersionApplicationStart|newVersionEffectiveMonth|newVersionMonth/);
 }
});
