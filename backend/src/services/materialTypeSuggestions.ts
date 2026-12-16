import {titleCaseWords} from '../utils/humanTextCase';

const key=(row:any)=>titleCaseWords(String(row.nameEn||row.nameKo||row.nameVi||'').normalize('NFKC').trim());
// Share descriptive names only. Actual type IDs and all company-owned records
// continue to be resolved through the requesting company's existing save path.
export async function sharedMaterialTypeSuggestions(db:any,baseId:number,localTypes:any[]){
 const rows=await db.codeItemType.findMany({where:{baseId},select:{nameEn:true,nameKo:true,nameVi:true},orderBy:{id:'asc'}});
 const seen=new Set(localTypes.map(key)),result=[];
 for(const row of rows){
  const identity=key(row);if(!identity||seen.has(identity))continue;
  seen.add(identity);result.push({nameEn:row.nameEn,nameKo:row.nameKo,nameVi:row.nameVi});
 }
 return result;
}
