import {projectGrade,projectRating,scoreDisplay} from './ratings.js';
import {holdingExperience} from './holding-analysis.mjs';
export const safe=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const number=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
export const percent=v=>Number.isFinite(v)?(100*v).toFixed(2)+'%':'—';
export const pp=v=>Number.isFinite(v)?(v>0?'+':'')+(v*100).toFixed(2)+' pp':'—';
export const table=(head,rows)=>'<div class="track-scroll"><table><thead><tr>'+head.map(v=>'<th>'+safe(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
export const experienceHeader=['基金','持有期','盈利比例','跑赢同类比例','收益中位数','收益 P10','最深回撤','修复天数中位数','盈利窗口数 / 总数','跑赢 / 可比','回撤有效窗口','已修复 / 期末未修复'];
export function experienceRows(funds) {
  return funds.flatMap(f=>holdingExperience(f).map(x=>[f.name,x.months+'个月',x.profit,x.beat,x.median,x.p10,x.worstDD,x.repair,
    x.wins+' / '+x.n,x.beats+' / '+x.paired,x.ddSamples,x.recovered+' / '+x.unrecovered]));
}
export function experiencePanel(funds) {
  const data=funds.map(f=>({f,x:holdingExperience(f)}));
  const rows=[3,6,12].flatMap((m,i)=>data.map(({f,x:list})=>{
    const x=list[i], tip=(x.start||'—')+' 至 '+(x.end||'—')+' · 盈利 '+x.wins+'/'+x.n+'，超额 '+x.beats+'/'+x.paired+'，回撤有效 '+x.ddSamples+'，已修复 '+x.recovered+'，期末未修复 '+x.unrecovered;
    const cells=[...(funds.length>1?[f.name]:[]),m+'个月',percent(x.profit),percent(x.beat),percent(x.median),percent(x.p10),percent(x.worstDD),number(x.repair,0),String(x.n)];
    return '<tr tabindex="0" title="'+safe(tip)+'">'+cells.map(s=>'<td>'+safe(s)+'</td>').join('')+'</tr>';
  }));
  return '<section class="panel track-panel" id="holding-experience"><h3>持有体验</h3><div class="track-scroll"><table><thead><tr>'+[...(funds.length>1?['基金']:[]),'持有期','历史持有盈利比例','跑赢同类比例','收益中位数','收益 P10','最深回撤','修复天数中位数','窗口数'].map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div><details><summary>样本与计算口径</summary><p>以最近三年的周净值为买入点。满期后取七天内首个净值。P10 为持有收益第 10 百分位。最深回撤取各窗口最大回撤的最大值，修复天数从该窗口最大回撤的谷底算到重返前高，只统计期内修复的窗口。</p>'+table(['基金','持有期','样本区间','盈利窗口 / 有效窗口','超额窗口 / 同类可比','回撤有效窗口','已修复 / 期末未修复'],data.flatMap(({f,x})=>x.map(v=>[f.name,v.months+'个月',(v.start||'—')+' 至 '+(v.end||'—'),v.wins+' / '+v.n,v.beats+' / '+v.paired,v.ddSamples,v.recovered+' / '+v.unrecovered])))+'</details></section>';
}
export const contributionHeader=['基金','代码','期初权重','区间收益','组合收益贡献','波动贡献占比','与组合的相关系数'];
export const contributionData=p=>(p?.contributions||[]).map(r=>[r.name,r.code,r.weight,r.ret,r.contribution,r.risk,r.correlation]);
function compositeBadge(row) {
  const grade=projectGrade(row.score), rating=projectRating(row.score);
  const label=grade==='未评级'?'未评级':scoreDisplay(row.score)+' '+rating;
  const hint='最新综合评分 R · '+label+(row.scoreDate?' · '+row.scoreDate:'');
  return '<span class="attr-rating grade-'+(grade==='未评级'?'unrated':grade)+'" title="'+safe(hint)+'" aria-label="'+safe(hint)+'">'+
    (grade==='未评级'?'未评级':'<b>'+scoreDisplay(row.score)+'</b><small>'+rating+'</small>')+'</span>';
}
function attributionTable(rows) {
  const head=['基金 / 展示份额','综合 R','期初权重','区间收益','组合收益贡献','波动贡献占比','波动占比 − 资金权重','与组合的相关系数'];
  const body=rows.map(r=>{
    const gap=Number.isFinite(r.risk)?r.risk-r.weight:null;
    const meta=[r.code,r.peerGroup].filter(Boolean).join(' · ');
    return '<tr><td><button class="pa-fund-link" type="button" data-attr-fund="'+safe(r.id)+'">'+safe(r.name)+'</button><small>'+safe(meta)+'</small></td>'+
      '<td>'+compositeBadge(r)+'</td><td>'+percent(r.weight)+'</td><td>'+percent(r.ret)+'</td>'+
      '<td class="attr-table-return">'+pp(r.contribution)+'</td><td class="attr-table-risk">'+percent(r.risk)+'</td><td>'+pp(gap)+'</td><td>'+number(r.correlation,3)+'</td></tr>';
  }).join('');
  return '<div class="pa-table-scroll attr-table"><table aria-label="持仓贡献明细"><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
}
function contributionFigure(rows,risk,p) {
  const field=risk?'risk':'contribution';
  const ranked=rows.filter(r=>Number.isFinite(r[field])).sort((a,b)=>Math.abs(b[field])-Math.abs(a[field])).slice(0,8);
  const low=Math.min(0,...ranked.map(r=>r[field])), high=Math.max(0,...ranked.map(r=>risk?Math.max(r[field],r.weight):r[field]));
  const position=v=>100*(v-low)/(high-low||1),zero=position(0);
  const list=ranked.map(r=>{
    const at=position(r[field]),label=(risk?percent:pp)(r[field]);
    return '<li><span class="attr-fund-label"><span class="attr-fund-name" title="'+safe(r.name)+'">'+safe(r.name)+'</span>'+compositeBadge(r)+'</span><i class="attr-rail"><b class="'+(r[field]<0?'negative':'')+'" style="left:'+Math.min(zero,at)+'%;width:'+Math.abs(at-zero)+'%"></b>'+
      (low<0?'<em class="attr-zero" style="left:'+zero+'%"></em>':'')+(risk?'<em title="期初资金权重 '+percent(r.weight)+'" style="left:'+position(r.weight)+'%"></em>':'')+'</i><strong>'+label+'</strong></li>';
  }).join('');
  const cap=risk?'组合年化波动':'组合区间收益';
  return '<figure class="attr-figure '+(risk?'attr-risk':'attr-return')+'"><figcaption><div><h3>'+(risk?'波动贡献占比':'组合收益贡献')+'</h3><small>'+(risk?'竖线为期初资金权重':'单位为百分点')+(rows.length>8?' · 按绝对值显示前 8 只':'')+'</small></div><div class="attr-total"><small>'+cap+'</small><strong>'+percent(p.rawMetrics?.[risk?'vol':'ret'])+'</strong></div></figcaption>'+
    (list?'<ol>'+list+'</ol>':'<p>共同周收益样本或波动不足。</p>')+'</figure>';
}
export function contributions(p,mini=false,expanded=true) {
  const rows=p?.contributions||[];
  if(!rows.length)return '<p class="pa-note">所选区间缺少共同周净值。</p>';
  if(mini)return attributionTable(rows);
  return '<div class="attr-period">'+safe(p.start)+' — '+safe(p.end)+'<span>'+p.n+' 个共同周</span></div><div class="attr-charts">'+contributionFigure(rows,false,p)+contributionFigure(rows,true,p)+'</div>'+
    '<details class="attribution-detail"'+(expanded?' open':'')+'><summary>贡献明细 <small>'+rows.length+' 只基金</small></summary>'+attributionTable(rows)+'<p class="pa-note">收益贡献等于期初资金权重乘以区间收益，各项合计为组合收益。波动贡献按各持仓逐周收益贡献与组合收益的协方差分解。</p><div data-correlations></div></details>';
}
