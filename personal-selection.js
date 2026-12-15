import {readJSON,saveLocal} from './resources.js';
import {matchesFund} from './fund-match.js';
import {browserStatus,browserBacktest} from './personal-browser-client.js';
import {scoreTrack,allocationStrip,metricCell} from './numeric-display.js';
import {combinedChart,bindChartTooltips} from './detail.js';
import {projectRating,projectGrade,scoreDisplay} from './ratings.js';
import {redrawTimeChart} from './time-navigator.js';
import {renderPagination} from './pagination.js';

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=x=>x!=null&&Number.isFinite(+x);
const number=(x,n=2)=>finite(x)?(+x).toFixed(n):'—';
const percent=x=>finite(x)?number(x*100)+'%':'—';
const names={R:'原综合分 R',P:'收益分 P',S:'手动配比分 S',peer:'同类平均'};
const strategies=Object.keys(names);
const colors={R:'#155d9c',P:'#b27635',S:'#795e9e',peer:'#84909d'};
function strategyLabel(key){
 return `<span class="personal-series-label" style="--series-color:${colors[key]}">${names[key]}</span>`;
}
const datasets={'pure_all': '全部纯债', 'long_all': '中长期', 'short_all': '短期', 'pure_rate': '利率', 'pure_credit': '信用', 'primary_all': '一级'};
const STORE='bond_portal_personal_manual_v1';
export function manualScore(p,q,alpha){if(alpha===0)return finite(p)?+p:null;if(alpha===1)return finite(q)?+q:null;return finite(p)&&finite(q)?(1-alpha)*p+alpha*q:null;}
function inScope(f,d){if(d==='primary_all')return f.type==='一级债基';if(!['中长期纯债','短债'].includes(f.type))return false;const short=f.type==='短债';if(d==='short_all'&&!short||d==='long_all'&&short)return false;return d.endsWith('_rate')?f.style==='利率型':d.endsWith('_credit')?f.style==='信用型':true;}
export function selectCandidates(funds,scores,state,method=state.method){return funds.filter(f=>inScope(f,state.dataset)).map(f=>{const s=scores.get(f.id)||{};return {...f,...s,S:manualScore(s.P,s[state.risk],state.alpha)}}).filter(f=>finite(f[method])).sort((a,b)=>b[method]-a[method]||a.code.localeCompare(b.code)).slice(0,state.count);}
function score(value){return finite(value)?`<span class="personal-score grade-${projectGrade(value)}">${scoreDisplay(value)}<small>${projectRating(value)}</small>${scoreTrack(value)}</span>`:'<span class="personal-missing">—</span>';}

export async function mountPersonalSelection(host,ctx){
 host.innerHTML='<div class="personal-workspace"><section class="panel"><p>正在载入评分…</p></section></div>';
 const root=host.firstElementChild;
 let saved={};try{saved=JSON.parse(localStorage.getItem(STORE)||'{}')}catch{}
 const state={dataset:'pure_all',alpha:.5,risk:'Q_B',count:30,method:'S',cost_bps:5,backwindow:'all',page:1,query:'',...saved};
 if(typeof state.dataset!=='string'||!Object.hasOwn(datasets,state.dataset))state.dataset='pure_all';
 if(!['Q_A','Q_B'].includes(state.risk))state.risk='Q_B';
 state.alpha=finite(state.alpha)&&state.alpha>=0&&state.alpha<=1?Math.round(state.alpha*20)/20:.5;
 if(![0,5,10].includes(state.cost_bps))state.cost_bps=5;
 if(!['all','1y','2022','2026'].includes(state.backwindow))state.backwindow='all';
 state.count=+state.count;if(![30,60,100].includes(state.count))state.count=30;
 state.method='S';state.page=1;state.query='';
 let payload,server=null,result=null,busy=false,statusMessage='',jobGeneration=0,autoTimer=null,pending=false,disposed=false;
 try{[payload,server]=await Promise.all([readJSON('data/personal_selection.json',{retain:true}),browserStatus()]);}
 catch(error){root.innerHTML=`<section class="panel"><p>${esc(error.message)}</p></section>`;return;}
 if(!root.isConnected)return;
 const scores=new Map(payload.rows.map(r=>[r.id,r]));
 let annualYear='latest';
 const chartSize=new ResizeObserver(entries=>{
  for(const {target} of entries){
   const svg=target.querySelector('.v3-nav-plot svg');
   if(svg&&svg.viewBox.baseVal.width!==Math.max(320,target.clientWidth))redrawTimeChart(target.parentElement);
  }
 });
 function save(){const {dataset,alpha,risk,count,cost_bps,backwindow}=state;saveLocal(STORE,{dataset,alpha,risk,count,cost_bps,backwindow});}
 function info(){return `<div class="personal-formula"><strong>S = ${number((1-state.alpha)*100,0)}% P + ${number(state.alpha*100,0)}% ${state.risk}</strong><span>评分日 ${esc(payload.metadata.score_date)}</span></div>`;}
 let ranks,rankKey,sliderFrame;
 function render(keepControls=false){
  const key=[state.dataset,state.alpha,state.risk,state.count].join('|');
  if(key!==rankKey){
    const s=selectCandidates(ctx.funds,scores,state,'S');
    const r=selectCandidates(ctx.funds,scores,state,'R');
    const rIds=new Set(r.map(x=>x.id));
    ranks={S:s,R:r,overlap:s.filter(x=>rIds.has(x.id)).length};
    rankKey=key;
  }
  const selected=ranks[state.method]??=selectCandidates(ctx.funds,scores,state,state.method);
  const overlap=ranks.overlap;
  const filtered=selected.filter(f=>!state.query||matchesFund(f,state.query));
  const perPage=20,pages=Math.max(1,Math.ceil(filtered.length/perPage));state.page=Math.min(state.page,pages);
  const view=filtered.slice((state.page-1)*perPage,state.page*perPage);
  const html=`<section class="panel personal-controls" aria-label="风险偏好选基"><div class="personal-control-row"><span>基金范围</span><div class="rangechips">${Object.entries(datasets).map(([key,label])=>`<button type="button" data-scope="${key}" class="${state.dataset===key?'active':''}" aria-pressed="${state.dataset===key}">${label}</button>`).join('')}</div></div>
  <div class="personal-control-grid"><label>风险分<select data-setting="risk"><option value="Q_B" ${state.risk==='Q_B'?'selected':''}>Q_B · 75%波动＋25%下行</option><option value="Q_A" ${state.risk==='Q_A'?'selected':''}>Q_A · 总波动</option></select></label><label>选取数量<select data-setting="count">${[30,60,100].map(n=>`<option value="${n}" ${state.count===n?'selected':''}>前 ${n} 只</option>`).join('')}</select></label><div class="personal-alpha"><label for="personal-alpha">风险配比 α <strong>${number(state.alpha*100,0)}%</strong></label><input id="personal-alpha" aria-label="风险配比α" type="range" min="0" max="100" step="5" value="${state.alpha*100}"><div><span>0% · 仅收益 P</span><span>100% · 仅风险 Q</span></div></div></div><div class="personal-mix-summary">${info()}${allocationStrip(state.alpha)}</div>
  <details class="personal-method"><summary>评分与基金池</summary><p>P：前30%周领先频率与截尾周超额幅度等权排名。R：保留原稳健β调整后的综合评分。${state.dataset==='primary_all'?'一级在整个一级池统一计算领先阈值、排名与回归。':'纯债P/R按利率、信用分别计算，风险分参考完整纯债风险池。'}</p><p>α=0时S直接等于P；α=1时直接等于Q；其余权重需要P、Q同时有效。下行波动以0为阈值、全部有效周为分母。</p></details></section>
  <section class="panel"><div class="personal-sectionhead"><div><h2>候选名单</h2><p>当前方案 ${selected.length} 只 · S与原R前${state.count}只重合 ${overlap} 只</p></div><div class="rangechips">${['R','S','P'].map(k=>`<button type="button" data-method="${k}" class="${state.method===k?'active':''}" aria-pressed="${state.method===k}">${names[k]}</button>`).join('')}</div></div>
  <div class="personal-list-actions"><input data-search aria-label="在当前候选名单内搜索基金" value="${esc(state.query)}" placeholder="搜索当前名单中的名称或份额代码"><span>等权配置</span><button type="button" data-send ${selected.length?'':'disabled'}>送至投资组合分析</button></div>
  <div class="v3-tablewrap personal-table"><table><thead><tr><th>名次</th><th>基金产品 / 代表份额</th><th>综合分 R</th><th>收益分 P</th><th>低波动 Q_A</th><th>75/25 Q_B</th><th>手动分 S</th><th>高频久期</th><th>比较</th></tr></thead><tbody>${view.map(f=>`<tr><td>${selected.indexOf(f)+1}</td><td class="left"><button class="personal-fund-link" data-open="${esc(f.id)}">${esc(f.name)}</button><small>${esc(f.code)} · ${esc(f.type)} · ${esc(f.type==='一级债基'?'一级统一池':f.style)}</small></td><td>${score(f.R)}</td><td>${score(f.P)}</td><td>${score(f.Q_A)}</td><td>${score(f.Q_B)}</td><td>${score(f.S)}</td><td><b>${finite(f.duration)?number(f.duration)+'年':'—'}</b><small>${esc(f.duration_date||'')}</small></td><td><button type="button" data-pk="${esc(f.id)}">${ctx.basket?.has(f.id)?"移出对比":"加入对比"}</button></td></tr>`).join('')||'<tr><td colspan="9">当前条件下暂无有效评分。</td></tr>'}</tbody></table></div><div data-pagination></div></section>
  <section class="panel"><div class="personal-sectionhead"><div><h2>R / P / S 组合对照</h2><p>与同类平均比较 · 周频 · 无风险：滞后1年期国债</p></div><div class="personal-backtest-controls"><label>信号区间<select data-setting="backwindow"><option value="all" ${state.backwindow==='all'?'selected':''}>全部可比历史</option><option value="2022" ${state.backwindow==='2022'?'selected':''}>2022年信号</option><option value="2026" ${state.backwindow==='2026'?'selected':''}>2026年信号</option><option value="1y" ${state.backwindow==='1y'?'selected':''}>最近一年</option></select></label><label>单边成本<select data-setting="cost_bps">${[0,5,10].map(n=>`<option value="${n}" ${state.cost_bps===n?'selected':''}>${n} bp</option>`).join('')}</select></label><span class="personal-auto-label">随参数自动更新</span></div></div>
  <p class="personal-job-status" role="status">${esc(statusMessage||(!server?'历史数据正在载入。':'参数调整后自动更新。'))}</p><div data-result>${result?resultHtml(result):'<div class="personal-result-empty">正在更新当前参数的组合表现…</div>'}</div></section>`;
  chartSize.disconnect();
  if(keepControls&&root.querySelector('.personal-controls')){
   const template=document.createElement('template');template.innerHTML=html;
   template.content.firstElementChild.remove();
   while(root.children.length>1)root.lastElementChild.remove();
   root.append(template.content);
   root.querySelector('.personal-alpha strong').textContent=number(state.alpha*100,0)+'%';
   root.querySelector('.personal-formula').outerHTML=info();root.querySelector('.metric-allocation').outerHTML=allocationStrip(state.alpha);
  }else root.innerHTML=html;
  renderPagination(root.querySelector('[data-pagination]'),{page:state.page,totalPages:pages,summary:`${filtered.length} 只候选`,onChange:p=>{state.page=p;render();},empty:!filtered.length,label:'个性选基分页'});
  root.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>{state.dataset=b.dataset.scope;state.method='S';state.page=1;save();queueRun();render();});
  root.querySelectorAll('[data-method]').forEach(b=>b.onclick=()=>{state.method=b.dataset.method;state.page=1;render();});
  root.querySelectorAll('[data-setting]').forEach(el=>el.onchange=()=>{const key=el.dataset.setting;state[key]=['count','cost_bps'].includes(key)?+el.value:el.value;state.method='S';state.page=1;save();queueRun();render();});
  root.querySelector('#personal-alpha').oninput=e=>{
   state.alpha=+e.target.value/100;state.method='S';state.page=1;
   queueRun();cancelAnimationFrame(sliderFrame);
   sliderFrame=requestAnimationFrame(()=>{if(!disposed&&root.isConnected){save();render(true)}});
  };
  root.querySelector('#personal-alpha').onchange=()=>{if(pending){clearTimeout(autoTimer);autoTimer=null;run();}};
  root.querySelector('[data-search]').oninput=e=>{const at=e.target.selectionStart;state.query=e.target.value;state.page=1;render();const input=root.querySelector('[data-search]');input.focus();input.setSelectionRange(at,at);};
  root.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>ctx.open(b.dataset.open));
  root.querySelectorAll('[data-pk]').forEach(b=>b.onclick=()=>{ctx.add(b.dataset.pk);render();});
  root.querySelector('[data-send]').onclick=()=>ctx.usePortfolio({name:`${datasets[state.dataset]} · ${names[state.method]}前${selected.length}`,rows:selected.map(f=>({id:f.id,weight:1/selected.length}))});

  if(result){
   root.querySelector('[data-holding-signal]')?.addEventListener('change',e=>{root.querySelector('[data-holding-table]').innerHTML=holdingsHtml(result,+e.target.value)});
   root.querySelector('[data-annual-filter]')?.addEventListener('click',e=>{
    const button=e.target.closest('[data-year]');
    if(!button)return;
    annualYear=button.dataset.year;
    for(const b of root.querySelectorAll('[data-year]'))b.setAttribute('aria-pressed',String(b===button));
    for(const group of root.querySelectorAll('[data-annual-group]'))group.hidden=annualYear!=='all'&&group.dataset.annualGroup!==annualYear;
   });
   bindChartTooltips(root);
   const plot=root.querySelector('.personal-chart-panel .time-chart-plot');
   if(plot)chartSize.observe(plot);
  }
 }
 function annualTable(annual,win){
  if(!annual.length)return '';
  const years=annual.slice().reverse();
  const selected=annualYear==='all'||years.some(y=>String(y.year)===annualYear)?annualYear:String(years[0].year);
  const choices=[...years.map(y=>String(y.year)),'all'];
  const groups=years.map(y=>`<tbody data-annual-group="${y.year}" ${selected!=='all'&&String(y.year)!==selected?'hidden':''}>${strategies.map((k,i)=>{
   const m=y.methods[k];
   return `<tr>${i===0?`<th class="personal-year" rowspan="${strategies.length}" scope="rowgroup">${y.year}${y.partial?'<small>部分年度</small>':''}</th>`:''}<th class="personal-strategy" scope="row">${strategyLabel(k)}</th><td>${percent(m.annual_return)}</td><td>${percent(m.vol)}</td><td>${number(m.sharpe)}</td><td>${percent(m.mdd)}</td><td>${win(m)}</td><td>${m.valid_weeks}/${m.weeks}</td></tr>`;
  }).join('')}</tbody>`).join('');
  return `<section class="personal-annual"><div class="personal-annual-head"><h3>分年度表现</h3><div data-annual-filter role="group" aria-label="选择年度">${choices.map(year=>`<button type="button" data-year="${year}" aria-pressed="${selected===year}">${year==='all'?'全部年度':year}</button>`).join('')}</div></div><div class="v3-tablewrap personal-performance"><table><thead><tr><th scope="col">年度</th><th scope="col" class="personal-strategy">方案</th><th scope="col">年化收益</th><th scope="col">年化波动</th><th scope="col">夏普</th><th scope="col">最大回撤</th><th scope="col">完整月超额胜率</th><th scope="col">有效周 / 全部</th></tr></thead>${groups}</table></div></section>`;
 }
 function resultHtml(data){
  const series=strategies.map(k=>({name:names[k],points:data.curves[k],color:colors[k]}));
  const scale=key=>Math.max(0,...Object.values(data.summary).map(m=>Math.abs(m[key]??0)));
  const win=m=>m.monthly_comparable_n?`${percent(m.monthly_excess_win)}<small>${m.monthly_win_n}/${m.monthly_comparable_n} 月${m.monthly_gap_n?` <span class="personal-month-gap">缺${m.monthly_gap_n}月</span>`:''}</small>`:m.monthly_gap_n?`—<small>缺${m.monthly_gap_n}月</small>`:'—';
  const summaryWin=m=>m.monthly_comparable_n?`${percent(m.monthly_excess_win)}<small>${m.monthly_win_n}/${m.monthly_comparable_n}个月 · 缺${m.monthly_gap_n||0}月</small>`:m.monthly_gap_n?`—<small>0个可比完整月 · 缺${m.monthly_gap_n}月</small>`:'—';
  return `<div class="personal-run-caption"><b>已计算：${datasets[data.request.dataset]} · 前${data.request.count}只 · α=${number(data.request.alpha*100,0)}% · ${data.request.risk} · ${data.request.cost_bps}bp</b><span>共同统计：${esc(data.metadata.start)} — ${esc(data.metadata.end)}</span></div>
  ${pendingHtml(data)}
  <div class="v3-tablewrap personal-performance"><table><thead><tr><th>方案</th><th>累计收益</th><th>年化收益</th><th>年化波动</th><th title="超额周收益均值/样本标准差×√52；无风险收益为滞后1年期国债，不足13周留空">夏普</th><th>最大回撤</th><th>完整自然月超额胜率</th><th>有效周 / 全部</th></tr></thead><tbody>${['R','P','S','peer'].map(k=>{const m=data.summary[k];return `<tr><th style="border-left:3px solid ${colors[k]}">${names[k]}</th><td>${metricCell(m.total_return,scale('total_return'),{kind:'return',format:'pct'})}</td><td>${metricCell(m.annual_return,scale('annual_return'),{kind:'return',format:'pct'})}</td><td>${metricCell(m.vol,scale('vol'),{kind:'risk',format:'pct'})}</td><td>${metricCell(m.sharpe,scale('sharpe'),{kind:'neutral',format:'number'})}</td><td>${metricCell(m.mdd,scale('mdd'),{kind:'risk',format:'pct'})}</td><td>${summaryWin(m)}</td><td>${m.valid_weeks}/${m.weeks}${m.gap_weeks?'<small>保留真实净值缺口</small>':''}</td></tr>`}).join('')}</tbody></table></div>
  <section class="personal-chart-panel" data-fit-chart><h3>收益与回撤</h3>
  ${combinedChart(series,{title:'原R、收益P、手动S与同类平均',height:440,preserveTrailingGaps:true,excessChoices:['R','P','S'].map(k=>({name:names[k],benchmarkName:'同类平均',fundPoints:data.curves[k],benchmarkPoints:data.curves.peer}))})}</section>
  ${annualTable(data.annual,win)}
  <details class="personal-holdings"><summary>逐期名单与交易成本</summary><label>信号日期 <select data-holding-signal>${data.holdings.R.map((h,i)=>`<option value="${i}" ${i===data.holdings.R.length-1?'selected':''}>${h.signal} → ${h.start}</option>`).reverse().join('')}</select></label><div data-holding-table>${holdingsHtml(data,data.holdings.R.length-1)}</div></details>
  `;
 }
 function pendingHtml(data){const latest=data.latest_observation;if(!latest?.pending_weeks)return '';return `<div class="personal-pending"><div><strong>最新周数据覆盖 · ${esc(latest.date)}</strong><span>共同完整统计至 ${esc(latest.statistics_end)} · 另有${latest.pending_weeks}周待可比</span></div><p>以下产品缺少同日净值。</p><div class="personal-pending-counts">${['R','P','S'].map(k=>{const m=latest.methods[k];return `<span><b>${names[k]}</b> ${m.ending_available_n}/${m.N}只 · 目标权重覆盖${percent(m.ending_target_weight_coverage)}</span>`}).join('')}</div><details><summary>查看缺口产品与执行信息</summary>${['R','P','S'].map(k=>{const m=latest.methods[k];return `<p><b>${names[k]}</b> · ${esc(m.signal)}信号，${esc(m.start)}执行；${m.missing_ending_codes.length?m.missing_ending_names.map((name,i)=>esc(name)+'（'+esc(m.missing_ending_codes[i])+'）').join('、'):'所选产品均有同日观测'}</p>`}).join('')}</details></div>`;}
 function holdingsHtml(data,index){return `<div class="personal-holdings-grid">${['R','P','S'].map(k=>{const h=data.holdings[k][index];if(!h)return '';return `<article><h4>${names[k]}</h4><p>${h.selected_n}/${h.N}只 · 双边换手${percent(h.turnover)} · 成本${finite(h.cost)?number(h.cost*10000)+'bp':'—'}</p><p>${esc(h.start)} — ${esc(h.end)}</p><ol>${h.names.map((name,i)=>`<li>${esc(name)}<small>${esc(h.ids[i])}</small></li>`).join('')}</ol></article>`}).join('')}</div>`;}
 function queueRun(){
  clearTimeout(autoTimer);jobGeneration++;pending=true;result=null;
  statusMessage=server?'正在更新组合表现…':'历史数据正在载入。';
  autoTimer=setTimeout(()=>{autoTimer=null;run();},400);
 }
 async function run(){
  if(busy||!server||disposed||!root.isConnected)return;
  pending=false;
  let start=server.signal_start,end=server.signal_end;
  if(state.dataset==='primary_all'&&server.primary_signal_start)start=server.primary_signal_start;
  if(state.backwindow==='2022'){start=start>'2022-01-01'?start:'2022-01-01';end='2022-12-31';}
  if(state.backwindow==='2026')start='2026-01-01';
  if(state.backwindow==='1y')start='2025-10-31';
  const request={dataset:state.dataset,risk:state.risk,alpha:state.alpha,count:state.count,cost_bps:state.cost_bps,start,end};
  const token=jobGeneration;busy=true;statusMessage='正在计算组合表现…';render(true);
  try{
   const calculated=await browserBacktest(request);
   if(!disposed&&token===jobGeneration){result=calculated.result;statusMessage='已更新为当前参数。';}
  }catch(error){if(token===jobGeneration)statusMessage=error.message;}
  finally{
   busy=false;
   if(!disposed&&root.isConnected){render(true);if(pending&&autoTimer===null)run();}
  }
 }
 render();run();
 return {dispose(){cancelAnimationFrame(sliderFrame);chartSize.disconnect();disposed=true;jobGeneration++;clearTimeout(autoTimer);}};
}
