export const materialMasterText={
 ko:{title:'자재 마스터',required:'필수 입력 속성',optional:'선택 입력 속성',shared:'모든 봉제공장이 공통으로 사용하는 코드·품명과 입력 기준입니다. 자재 품목과 재고는 회사별로 관리합니다.',items:'소속 자재 품목',owner:'소유자',type:'타입',color:'색상',unit:'단위'},
 en:{title:'Material master',required:'Required attributes',optional:'Optional attributes',shared:'Codes, names and input requirements are shared across garment factories. Material items and stock belong to each company.',items:'Material items',owner:'Owner',type:'Type',color:'Color',unit:'Unit'},
 vi:{title:'Danh mục vật tư',required:'Thuộc tính bắt buộc',optional:'Thuộc tính tùy chọn',shared:'Mã, tên và yêu cầu nhập liệu dùng chung cho các nhà máy may. Mặt hàng vật tư và tồn kho được quản lý riêng theo công ty.',items:'Mặt hàng vật tư thuộc danh mục',owner:'Chủ sở hữu',type:'Loại',color:'Màu sắc',unit:'Đơn vị'}
};
export function materialInputModes(base){
 const settings=base.materialSettings||{},inputs=settings.masterInputs;
 return {owner:'REQUIRED',type:inputs===undefined?base.attributeInputs?.type||'HIDDEN':inputs.type||'HIDDEN',color:inputs===undefined?settings.colorInput||'HIDDEN':inputs.color||'HIDDEN',unit:'REQUIRED'};
}
export const materialInputLabels=(base,language,mode)=>{
 const t=materialMasterText[language]||materialMasterText.en;
 return Object.entries(materialInputModes(base)).filter(([,value])=>value===mode).map(([key])=>t[key]).join(' · ')||'—';
};
