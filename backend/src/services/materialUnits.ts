export const UNIT_CATEGORIES=['PACKAGING','WINDING','LENGTH','AREA','WEIGHT','VOLUME','COUNT','TIME','SERVICE'];
// Legacy definitions retain their explicit units until a classified setting is saved.
export function materialUnits(base:any,units:any[]){
 const categories=base?.materialSettings?.unitCategories;
 const ids=base?.materialSettings?.unitIds??[base?.materialUnitId];
 return units.filter(unit=>unit.isActive!==false&&(categories===undefined?ids.includes(unit.id):categories.some((category:string)=>unit.categories?.includes(category))));
}
