import test from 'node:test';
import assert from 'node:assert/strict';
import {approvalStageDisplay} from '../frontend/src/utils/approvalStageDisplay.mjs';

test('unassigned pools show role and required grade rather than candidate names',()=>{
 const stage={role:'ACCOUNTANT',gradeMatch:'MINIMUM',minimumGradeId:7,requiredGrade:{nameKo:'Grade KO',nameEn:'Manager',nameVi:'Grade VI'},candidates:[{id:1,name:'Alice'},{id:2,name:'Bob'}]};
 for(const [lang,grade,suffix] of [['ko','Grade KO',' \uc774\uc0c1'],['en','Manager',' or above'],['vi','Grade VI',' tr\u1edf l\u00ean']]){
  const display=approvalStageDisplay(stage,lang);
  assert.ok(display.endsWith(grade+suffix));assert.ok(!display.includes('Alice')&&!display.includes('Bob'));
 }
 assert.equal(approvalStageDisplay({...stage,employeeId:2},'ko'),'Bob');
 assert.equal(approvalStageDisplay({...stage,person:{name:'Actual approver'}},'ko'),'Actual approver');
});
test('exact grades, all grades and unknown conditions remain distinct',()=>{
 assert.ok(approvalStageDisplay({role:'ADMIN',gradeId:7},'ko',[{id:7,nameKo:'Grade KO'}]).endsWith('Grade KO'));
 assert.ok(approvalStageDisplay({role:'ADMIN',gradeMatch:'ANY'},'en').endsWith('All grades'));
 assert.equal(approvalStageDisplay({},'ko'),'\u2014');
});
