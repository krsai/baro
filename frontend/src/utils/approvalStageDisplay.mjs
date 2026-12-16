import {approvalBandText} from '../constants/approvalBands.js';
import {approvalLineText} from '../constants/approvalLine.js';

// A resolved employee is a specific assignment; unresolved pools show policy conditions.
export function approvalStageDisplay(stage,languageCode,grades=[]){
 const bands=approvalBandText[languageCode]||approvalBandText.en;
 const line=approvalLineText[languageCode]||approvalLineText.en;
 const candidates=stage.candidates||[];
 const assigned=stage.person||(stage.employeeId!=null?candidates.find(person=>person?.id===stage.employeeId):null);
 if(assigned?.name)return assigned.name;
 if(stage.employeeId&&stage.name)return stage.name;
 const gradeId=stage.minimumGradeId||stage.gradeId;
 const grade=stage.requiredGrade||grades.find(row=>row.id===gradeId)||candidates.find(person=>person?.gradeId===gradeId)?.grade||stage.grade;
 const gradeName=grade?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn']||grade?.name;
 const minimum=stage.gradeMatch==='MINIMUM'||Boolean(stage.minimumGradeId);
 const condition=[bands[stage.role]||stage.role,stage.gradeMatch==='ANY'?bands.allGrades:gradeName?gradeName+(minimum?line.orAbove:''):null].filter(Boolean).join(' / ');
 return condition||stage.name||'\u2014';
}
