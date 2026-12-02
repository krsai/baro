import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {getRowActionsLabel} from '../../../constants/rowActions';
import Dialog from '../../../components/AppDialog';
import React from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,Stack,Typography,Table,TableHead,TableBody,TableRow,TableCell,TableContainer} from '@mui/material';

const texts={
 ko:{title:'생산 수량 확인',hint:'주문 번호를 확인하세요. 같은 스타일의 다른 주문으로 변경할 수 있습니다.',order:'주문',process:'공정',target:'주문 수량',previous:'기존 기록',incoming:'이번 입력',excess:'초과 수량',other:'같은 스타일의 다른 주문',change:'이 주문으로 변경',confirm:'초과 수량 확인 후 저장'},
 en:{title:'Review production quantities',hint:'Check the order number. You can change to another order for the same style.',order:'Order',process:'Process',target:'Order quantity',previous:'Previously recorded',incoming:'This entry',excess:'Excess',other:'Other orders for the same style',change:'Use this order',confirm:'Confirm excess and save'},
 vi:{title:'Kiểm tra số lượng sản xuất',hint:'Kiểm tra số đơn hàng. Có thể chuyển sang đơn khác cùng mẫu.',order:'Đơn hàng',process:'Công đoạn',target:'Số lượng đặt',previous:'Đã ghi nhận',incoming:'Lần nhập này',excess:'Vượt',other:'Đơn hàng khác cùng mẫu',change:'Chọn đơn này',confirm:'Xác nhận vượt và lưu'}
};
export default function WorkQuantityReviewDialog({review,languageCode,onClose,onConfirm,onChangeOrder,busy}){
 const t=texts[languageCode]||texts.en,number=value=>Number(value||0).toLocaleString('en-US');
 const table=(items,alternative=false)=><TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{[t.order,t.process,t.target,t.previous,t.incoming,t.excess,...(alternative?[getRowActionsLabel(languageCode)]:[])].map((label,i)=><TableActionsHeader when={alternative&&i===6} languageCode={languageCode} key={i} align={i>=2&&i<=5?'right':'left'}>{label}</TableActionsHeader>)}</TableRow></TableHead><TableBody>{items.map((item,i)=><TableRow key={item.key||`${item.assignmentPlanId}:${i}`}><TableCell>{item.orderNumber}<Typography variant="caption" display="block">{item.styleName}</Typography></TableCell><TableCell>{item.processCode}<Typography variant="caption" display="block">{item.processName}</Typography></TableCell>{[item.target,item.previous,item.incoming,Math.max(0,item.excess??item.difference)].map((value,index)=><TableCell align="right" key={index}>{number(value)}</TableCell>)}{alternative&&<TableActionsCell showOpen={false}><Button disabled={busy||!onChangeOrder||item.selectable===false} onClick={()=>onChangeOrder(item)}>{t.change}</Button></TableActionsCell>}</TableRow>)}</TableBody></Table></TableContainer>;
 return <Dialog data-lookup-dialog="true" open={Boolean(review)} onClose={busy?undefined:onClose} fullWidth maxWidth="lg"><DialogTitle>{t.title}</DialogTitle><DialogContent><Stack spacing={2}>{table(review?.quantityReviewItems||[])}{Boolean(review?.quantityAlternatives?.length)&&<><Typography variant="subtitle2">{t.other}</Typography>{table(review.quantityAlternatives,true)}</>}</Stack></DialogContent><DialogActions><Button disabled={busy} variant="contained" onClick={onConfirm}>{t.confirm}</Button></DialogActions></Dialog>;
}
