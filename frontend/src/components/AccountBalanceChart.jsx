import React,{useEffect,useRef,useState} from 'react';
import {Box,Typography} from '@mui/material';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
import {balanceChartScale} from '../utils/balanceChartScale.mjs';
export default function AccountBalanceChart({points,currencyCode,label,fillHeight=false,minHeight=220,showLatestTooltip=true,step=false,renderPointDetails}){
 const container=useRef(null),[width,setWidth]=useState(1000),[selected,setSelected]=useState(null);
 const [measuredHeight,setMeasuredHeight]=useState(300);
 useEffect(()=>{const observer=new ResizeObserver(([entry])=>{setWidth(Math.max(280,entry.contentRect.width));if(fillHeight)setMeasuredHeight(Math.max(minHeight,entry.contentRect.height));});observer.observe(container.current);return()=>observer.disconnect();},[fillHeight,minHeight]);
 const height=fillHeight?measuredHeight:300,top=20,bottom=38,right=16;
 const {low,high,ticks}=balanceChartScale(points.map(row=>Number(row.balance)));
 const left=Math.min(width*.34,Math.max(48,...ticks.map(value=>value.toLocaleString('en-US').length*7+14))),plotWidth=width-left-right,plotHeight=height-top-bottom;
 const x=index=>left+index*plotWidth/Math.max(1,points.length-1),y=value=>top+(high-value)/(high-low)*plotHeight;
 const index=Math.max(0,Math.min(selected??points.length-1,points.length-1)),point=points[index];
 const choose=event=>{
  const svg=event.currentTarget,matrix=svg.getScreenCTM();
  if(!matrix||!points.length)return;
  const cursor=svg.createSVGPoint();cursor.x=event.clientX;cursor.y=event.clientY;
  const at=cursor.matrixTransform(matrix.inverse()).x;
  setSelected(Math.max(0,Math.min(points.length-1,Math.round((at-left)/plotWidth*(points.length-1)))));
 };
 const tooltipX=point?x(index):0,tooltipY=point?y(Number(point.balance)):0;
 const dateTickCount=Math.min(points.length,width<500?4:7),dateTicks=new Set(Array.from({length:dateTickCount},(_,i)=>Math.round(i*(points.length-1)/Math.max(1,dateTickCount-1))));
 const linePoints=points.flatMap((row,i)=>step&&i>0?[`${x(i)},${y(Number(points[i-1].balance))}`,`${x(i)},${y(Number(row.balance))}`]:[`${x(i)},${y(Number(row.balance))}`]).join(' ');
 return <Box ref={container} sx={{minWidth:0,position:'relative',width:'100%',height:fillHeight?'100%':300,minHeight:fillHeight?minHeight:300}} data-testid="account-balance-chart">
 <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} tabIndex={0} onPointerMove={choose} onPointerLeave={()=>setSelected(null)} onFocus={()=>{if(!showLatestTooltip&&selected===null)setSelected(points.length-1);}} onBlur={()=>{if(!showLatestTooltip)setSelected(null);}} onKeyDown={event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();setSelected(Math.max(0,Math.min(points.length-1,index+(event.key==='ArrowLeft'?-1:1))));}}} style={{display:'block',width:'100%',height:fillHeight?'100%':300}}>
  {ticks.map(value=><g key={value}><line x1={left} x2={width-right} y1={y(value)} y2={y(value)} stroke="var(--color-border, #e1e8ef)"/><text data-axis-tick x={left-10} y={y(value)+4} textAnchor="end" fill="currentColor" fontSize="12">{value.toLocaleString('en-US')}</text></g>)}
  {points.filter((_,i)=>dateTicks.has(i)).map(row=>{const i=points.indexOf(row);return <text data-axis-date key={row.date} x={x(i)} y={height-12} textAnchor={i===points.length-1?'end':'middle'} fill="currentColor" fontSize="12">{row.date.slice(5)}</text>;})}
  <polyline data-balance-line points={linePoints} fill="none" stroke="#2e74ff" strokeWidth="3" strokeLinejoin="round"/>
  {point&&<><line x1={x(index)} x2={x(index)} y1={top} y2={height-bottom} stroke="#98b8ee" strokeDasharray="4 4"/><circle cx={x(index)} cy={y(Number(point.balance))} r="5" fill="#2e74ff"/></>}
 </svg>
 {point&&(showLatestTooltip||selected!==null)&&<Box role="status" data-testid="balance-chart-tooltip" sx={{position:'absolute',pointerEvents:'none',left:Math.max(0,Math.min(width-180,tooltipX+12)),top:Math.max(0,Math.min(height-(renderPointDetails?112:64),tooltipY>90?tooltipY-68:tooltipY+12)),maxWidth:180,px:1.25,py:.75,bgcolor:'background.paper',border:1,borderColor:'divider',borderRadius:1,boxShadow:2}}><Typography variant="caption" color="text.secondary" display="block">{point.date}</Typography>{renderPointDetails?.(point)}<Typography align="right" variant="body2" fontWeight={600} sx={{fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{formatLedgerMoney(point.balance,currencyCode)}</Typography></Box>}
 </Box>;
}
