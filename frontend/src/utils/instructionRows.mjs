const key=value=>String(value??'').trim().toUpperCase();
function match(options,value){
 const found=options.filter(o=>key(value)&&[o.name,o.nameKo,o.nameVi,o.nameEn,o.code].some(v=>key(v)===key(value)));
 return found.length===1?found[0]:null;
}
export function instructionDraft(form,result,{styles,colors,sizes,genders,create}){
 const items=form.items.map(item=>({...item,sizeQuantities:{...item.sizeQuantities}}));
 const overlaps=[],missing=[];
 for(const [index,row] of result.rows.entries()){
  const style=match(styles,row.style),color=match(colors,row.color);
  const size=sizes.find(s=>key(s)===key(row.size));
  const gender=genders.length===1?genders[0]:genders.find(g=>key(g)===key(row.gender));
  if(!style||!color||!size||!gender){
   missing.push({index,fields:[!style&&'style',!color&&'color',!gender&&'gender',!size&&'size'].filter(Boolean)});
   continue;
  }
  let item=items.find(i=>String(i.styleId)===String(style.id)&&String(i.colorId)===String(color.id)&&i.gender===gender);
  if(!item){
   item={...create(),styleId:style.id,styleName:style.name,styleCode:style.code,colorId:color.id,colorName:color.name,colorCode:color.code,gender};
   items.push(item);
  }
  const current=Number(item.sizeQuantities[size]||0);
  if(current>0)overlaps.push([style.code||style.name,color.name,gender,size,current+' + '+row.quantity+' = '+(current+row.quantity)].join(' · '));
  item.sizeQuantities[size]=current+row.quantity;
 }
 const due=result.dueDate;
 const valid=/^\d{4}-\d{2}-\d{2}$/.test(due)&&Number.isFinite(Date.parse(due))&&new Date(due).toISOString().startsWith(due);
 const conflicting=Boolean(form.orderNumber&&result.orderNumber&&key(form.orderNumber)!==key(result.orderNumber));
 const next={...form,orderNumber:form.orderNumber||result.orderNumber,dueDate:form.dueDate||(valid?due:''),items};
 return {next,overlaps,missing,conflicting};
}
