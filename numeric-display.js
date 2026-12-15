// Display helpers only: all values and historical percentiles come from existing data.
const valid=x=>x!==null&&x!==undefined&&Number.isFinite(+x);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const percentileTone=p=>!valid(p)?'missing':p>=80?'high':p>=60?'upper':p<=20?'low':'middle';
export function percentileBadge(value,label){
 if(!valid(value))return `<span class="metric-rank metric-tone-missing"><span>${esc(label)}</span><b>—</b><small>历史不足</small></span>`;
 const p=Math.max(0,Math.min(100,+value)),tone=percentileTone(p),position=p>=80?'高位':p>=60?'偏高':p<=20?'低位':'中位区间';
 return `<span class="metric-rank metric-tone-${tone}" data-percentile="${p}" aria-label="${esc(label)}历史分位${p.toFixed(1)}%，${position}"><span>${esc(label)}</span><b>P${p.toFixed(1)}</b><small>${position}</small><span class="metric-rank-track" aria-hidden="true"><i style="left:${p}%"></i></span></span>`;
}
export function percentilePair(one,three){return `<div class="metric-ranks">${percentileBadge(one,'近1年')}${percentileBadge(three,'近3年')}</div>`;}
export function currentReading(value,unit,date,{one=null,three=null,ranked=false,extra='',digits=3}={}){
 const tone=ranked?percentileTone(valid(three)?three:one):'middle';
 return `<div class="metric-readout"><div class="metric-current"><span>当前</span><strong class="metric-tone-${tone}">${valid(value)?(+value).toFixed(digits):'—'}<em>${esc(unit)}</em></strong><small>${esc(date)}</small></div>${ranked?percentilePair(one,three):''}${extra?`<div class="metric-extra">${extra}</div>`:''}</div>`;
}
export function changeBadge(value,unit='',digits=3){
 if(!valid(value))return '<span class="metric-tone-missing">—</span>';
 return `<span class="metric-change metric-tone-${value>0?'high':value<0?'low':'middle'}">${value>0?'↑ +':value<0?'↓ ':''}${(+value).toFixed(digits)}${esc(unit)}</span>`;
}
export function signalGauge(value,label='信号'){
 if(!valid(value))return '';
 const v=Math.max(-1,Math.min(1,+value));
 return `<div class="metric-signal" aria-label="${esc(label)}${v.toFixed(3)}，范围负1至正1"><div class="metric-signal-track"><i style="left:${(v+1)*50}%"></i></div><div><span>偏空 −1</span><span>中性</span><span>偏多 +1</span></div></div>`;
}
export function scoreTrack(value){return valid(value)?`<span class="metric-score-track" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,+value))}%"></i></span>`:'';}
export function metricCell(value,max,{format='pct',kind='neutral'}={}){
 if(!valid(value))return '<span class="metric-tone-missing">—</span>';
 const tone=kind==='return'?(value>0?'high':value<0?'low':'middle'):kind==='risk'?'upper':'middle';
 const text=format==='pct'?(+value*100).toFixed(2)+'%':(+value).toFixed(2);
 const width=valid(max)&&max>0?Math.min(100,Math.abs(value)/max*100):0;
 return `<span class="metric-cell metric-tone-${tone}" title="条长表示本列数值幅度，不是历史分位"><b>${text}</b><span aria-hidden="true"><i style="width:${width}%"></i></span></span>`;
}
export function allocationStrip(alpha){return `<div class="metric-allocation" aria-label="收益权重${Math.round((1-alpha)*100)}%，风险权重${Math.round(alpha*100)}%"><div><i style="width:${(1-alpha)*100}%"></i><i style="width:${alpha*100}%"></i></div><span>收益 ${Math.round((1-alpha)*100)}%</span><span>风险 ${Math.round(alpha*100)}%</span></div>`;}
