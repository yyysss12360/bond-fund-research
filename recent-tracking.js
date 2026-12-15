import {tagHintAttributes} from './tag-hints.js';
const labels={recent:'近期跑输',persistent:'持续跑输',volatility:'下行波动上升',drawdown:'回撤扩大'};
const rules={recent:'近4周至少3周跑输同类，累计超额≤−5bp',persistent:'近8周至少6周跑输同类，累计超额≤−10bp，且近4周累计超额为负',volatility:'近8周年化下行波动≥此前26周的1.5倍，且处于同类最高20%。下行波动以零收益为阈值；正收益周记0，负收益平方按全部有效周取平均，乘52后开平方',drawdown:'距近8周高点回撤≥10bp，净值创近4周新低，且回撤幅度处于同类最高20%'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=v=>Number.isFinite(v)?(v*100).toFixed(2)+'%':'—',bp=v=>Number.isFinite(v)?(v*10000).toFixed(1)+'bp':'—';
export function trackingKeys(f){return f.recent_tracking?.keys||[];}
export function trackingFilterHint(key){
 const extra=key==='volatility'?'此前26周指最近8周之前的26周。':['recent','persistent'].includes(key)?'超额收益以同类平均为基准；连续两周未触发后解除提示。1bp＝0.01%。':'10bp＝0.10%。';
 return tagHintAttributes(labels[key],rules[key]+'。'+extra+'同类范围：纯债按利率型、信用型分别比较，一级债基整体比较。');
}
function observed(t,key){
 if(key==='recent')return `近4周 ${t.losing4}/4 周跑输，累计超额 ${bp(t.excess4)}`;
 if(key==='persistent')return `近8周 ${t.losing8}/8 周跑输，累计超额 ${bp(t.excess8)}；近4周 ${bp(t.excess4)}`;
 if(key==='volatility')return `近8周下行波动 ${pct(t.down8)}，此前26周 ${pct(t.down26)}；同类分位 ${pct(t.down_percentile)}`;
 return `当前距近8周高点回撤 ${pct(t.drawdown8)}；同类分位 ${pct(t.drawdown_percentile)}`;
}
function hint(t,key){return `${rules[key]}。${observed(t,key)}。比较范围：${t.peer}。${key==='recent'?t.start4:t.start8} 至 ${t.end}。${['recent','persistent'].includes(key)?'跑输提示在连续两周未触发后解除。':''}${t.retained?.includes(key)?'本周条件已缓和，继续观察一周。':''}`;}
export function trackingChips(f,{empty=false}={}){
 const t=f.recent_tracking,keys=trackingKeys(f);
 if(!keys.length)return empty?`<span class="recent-empty">${t?.evaluated?'—':'待观察'}</span>`:'';
 return `<span class="recent-chips">${keys.map(key=>`<button type="button" class="recent-chip recent-${key}" data-hint-toggle ${tagHintAttributes(labels[key],hint(t,key))}>${labels[key]}</button>`).join('')}</span>`;
}
export function trackingPanel(f){
 const t=f.recent_tracking;if(!t?.keys?.length)return '';
 return `<section class="recent-panel" aria-label="近期风险提示"><div class="recent-panel-title"><strong>近期风险提示</strong><small>截至 ${esc(t.date)}</small></div><div class="recent-panel-items">${t.keys.map(key=>`<div>${trackingChips({...f,recent_tracking:{...t,keys:[key]}})}<span>${esc(observed(t,key))}</span></div>`).join('')}</div></section>`;
}
export function trackingSummary(rows){
 const tagged=rows.filter(r=>trackingKeys(r.fund).length),weight=tagged.reduce((sum,r)=>sum+r.weight,0);
 return `<div class="recent-summary"><strong>近期风险提示</strong><span>${tagged.length} 只 · 持仓权重 ${pct(weight)}</span><button type="button" data-tracking-filter aria-pressed="false">仅看触发持仓</button></div>`;
}
export function bindTrackingFilter(root=document){
 const button=root.querySelector('[data-tracking-filter]');if(!button)return;
 button.onclick=()=>{const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));button.textContent=active?'显示全部持仓':'仅看触发持仓';root.querySelectorAll('.pa-holdings tbody tr').forEach(row=>row.hidden=active&&!row.querySelector('.recent-chip'));};
}
