export const UNIT_CATEGORIES=['PACKAGING','WINDING','BUNDLE','LENGTH','AREA','WEIGHT','VOLUME','COUNT','TIME','SERVICE'];
// Legacy definitions retain their explicit units until a classified setting is saved.
export function materialUnits(base:any,units:any[]){
 const categories=base?.materialSettings?.unitCategories;
 const ids=base?.materialSettings?.unitIds??[base?.materialUnitId];
 const expanded=categories?.flatMap((category:string)=>category==='WINDING'?['WINDING','LENGTH']:category==='BUNDLE'?['BUNDLE','PACKAGING']:[category]);
 return units.filter(unit=>unit.isActive!==false&&(categories===undefined?ids.includes(unit.id):expanded.some((category:string)=>unit.categories?.includes(category)))).sort((a,b)=>Number(!a.categories?.some((category:string)=>categories?.includes(category)))-Number(!b.categories?.some((category:string)=>categories?.includes(category))));
}
