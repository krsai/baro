export const UNIT_CATEGORY_LABELS={PACKAGING:['포장','Packaging','Đóng gói'],WINDING:['권취','Winding','Cuộn sợi'],BUNDLE:['\uBB36\uC74C','Bundle','B\u00F3'],LENGTH:['길이','Length','Chiều dài'],AREA:['면적','Area','Diện tích'],WEIGHT:['중량','Weight','Khối lượng'],VOLUME:['부피','Volume','Thể tích'],COUNT:['수량','Count','Số lượng'],TIME:['시간','Time','Thời gian'],SERVICE:['서비스','Service','Dịch vụ']};
export const unitCategoryLabel=(key,language)=>UNIT_CATEGORY_LABELS[key]?.[language==='ko'?0:language==='vi'?2:1]||key;
export const unitCategoryFieldLabel=language=>({ko:'단위 속성',en:'Unit categories',vi:'Thuộc tính đơn vị'})[language]||'Unit categories';
export const unitCategoryRequiredMessage=language=>({ko:'활성 단위가 등록된 단위 속성을 선택해 주세요.',en:'Select a unit category with active registered units.',vi:'Chọn thuộc tính đơn vị có đơn vị đang hoạt động.'})[language]||'Select a unit category with active registered units.';
export function materialUnitCategories(base,units=[]){
 if(base?.materialSettings?.unitCategories!==undefined)return base.materialSettings.unitCategories;
 const ids=base?.materialSettings?.unitIds??[base?.materialUnitId];
 return Object.keys(UNIT_CATEGORY_LABELS).filter(category=>units.some(unit=>ids.includes(unit.id)&&unit.categories?.includes(category)));
}
