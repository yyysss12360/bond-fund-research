import {portalFetch as fetch} from './public-reader.js';
import {mountTimeChart} from './time-navigator.js';
import {excessSvg,EXCESS_METHOD} from './nav-excess.js';
import {renderStrategyComparison} from './research-comparison.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(+v);
const number=(v,d=2)=>finite(v)?(+v).toFixed(d):'—';
const pct=v=>finite(v)?number(+v*100)+'%':'—';
const datasets={pure_rate:'纯债利率',pure_credit:'纯债信用',pure_mix_style:'全部纯债（按持仓风格混选）',pure_mix_type:'全部纯债（按产品类型混选）',long_all:'中长期纯债',long_rate:'中长－利率',long_credit:'中长－信用',short_all:'短债',primary_all:'一级债基'};
const colors={long:'#1764a0',benchmark:'#cd8d35',relative:'#7658a4',positive:'#bb4151',negative:'#25846b',ir:'#ba782b'};
let serial=0;
const renderLifecycles=new WeakMap();
const chartStates=new WeakMap();

function metric(label,value,sub=''){return `<div class="rd-stat"><span>${label}</span><strong>${value}</strong>${sub?`<small>${sub}</small>`:''}</div>`;}
function pair(value,benchmark,formatter=pct){return `${formatter(value)} <em>/ ${formatter(benchmark)}</em>`;}
function empty(text){return `<div class="rd-empty">${esc(text)}</div>`;}
function escapeCsv(value){return '"'+String(value??'').replace(/"/g,'""')+'"';}
function download(name,rows){const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(escapeCsv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function factorDefinition(definition){
 const detail=definition?.detail;
 const formula=detail?.formula_text||detail?.formula||definition?.['公式与构造'];
 if(!formula)return '';
 const unit=detail?.unit&&!/^(比例使用小数；|小数收益或无量纲比率|原始因子按)/.test(detail.unit)?detail.unit:null;
 const windowLabel=definition?.window_label&&!definition.window_label.startsWith('原定义')?definition.window_label:detail?.window;
 const window=[windowLabel,detail?.frequency||definition?.frequency,unit].filter(Boolean).join(' · ');
 const inputs=(detail?.inputs||[]).filter(input=>input.code||input.role?.includes('回归'));
 const inputText=inputs.map(input=>[input.role,input.name,input.code&&!input.code.startsWith('indexid=')?`（${input.code}）`:''].filter(Boolean).join(' ')).join('；');
 const benchmark=detail?.benchmark&&!/^(具体市场解释变量|不需要比较指数)/.test(detail.benchmark)?detail.benchmark:null;
 const method=detail?.essential_method||detail?.method;
 return `<section class="rd-definition" aria-label="因子定义"><div class="rd-definition-head"><h4>因子定义</h4><span>${esc(window)}</span></div><dl><div><dt>核心公式</dt><dd class="rd-definition-formula">${esc(formula)}</dd></div>${benchmark?`<div><dt>计算基准</dt><dd>${esc(benchmark)}</dd></div>`:''}${inputText?`<div><dt>指数与变量</dt><dd>${esc(inputText)}</dd></div>`:''}${method&&!method.startsWith('按下述公式')?`<div><dt>计算要点</dt><dd>${esc(method)}</dd></div>`:''}</dl></section>`;
}

// Each path is drawn independently: missing intervals never become a line segment.
function chart(host,options){
 if(options.categories){drawResearchChart(host,options);return;}
 const series=options.series||[];
 mountTimeChart(host,{dates:series.flatMap(s=>s.points.map(p=>p.date)),points:(series[0]?.points||[]).map(p=>[p.date,p.value]),key:options.label||'',draw:(plot,start,end)=>drawResearchChart(plot,{...options,series:series.map(s=>({...s,points:s.points.filter(p=>p.date>=start&&p.date<=end)})),excessChoices:(options.excessChoices||[]).map(s=>({...s,points:s.points.filter(p=>p[0]>=start&&p[0]<=end)}))})});
}
function drawResearchChart(host,{series=[],categories=null,format=pct,bar=false,reference=0,label='',showLegend=true,height=252,excessChoices=[],excessIndex=0,excessVisible=true}){
 const saved=chartStates.get(host);
 if(saved?.label===label){
  series.forEach(item=>item.hidden=saved.hidden.has(item.name));
  excessVisible=saved.excessVisible;
  const index=excessChoices.findIndex(item=>item.name===saved.excessName);if(index>=0)excessIndex=index;
 }
 const remember=()=>chartStates.set(host,{label,hidden:new Set(series.filter(item=>item.hidden).map(item=>item.name)),excessName:excessChoices[excessIndex]?.name,excessVisible});
 const visible=series.filter(s=>!s.hidden),valid=visible.flatMap(s=>s.points.filter(p=>finite(p.value)));
 if(!valid.length){host.innerHTML=empty('暂无可比序列');return;}
 const hasExcess=excessChoices.length>0,excess=excessChoices[excessIndex]||excessChoices[0];
 const width=Math.max(280,host.clientWidth||600),left=58,right=hasExcess&&excessVisible?65:17,top=20,bottom=40,plotW=width-left-right,plotH=height-top-bottom;
 const xs=categories?categories.map((_,i)=>i):[...new Set(series.flatMap(s=>s.points.map(p=>Date.parse(p.date))))].filter(Number.isFinite).sort((a,b)=>a-b);
 if(!xs.length){host.innerHTML=empty('暂无有效日期');return;}
 const lowX=categories?-.5:xs[0],highX=categories?categories.length-.5:(xs.at(-1)>xs[0]?xs.at(-1):xs[0]+86400000);
 let low=Math.min(reference,...valid.map(p=>+p.value)),high=Math.max(reference,...valid.map(p=>+p.value));
 const spread=high-low||Math.max(Math.abs(high)*.1,.01);low-=spread*.1;high+=spread*.12;
 const x=value=>left+(value-lowX)/(highX-lowX)*plotW,y=value=>top+(high-value)/(high-low)*plotH;
 const xof=(p,i)=>categories?i:Date.parse(p.date);
 const ticks=Array.from({length:5},(_,i)=>low+(high-low)*i/4);
 const zero=Math.max(top,Math.min(top+plotH,y(reference)));
 const grid=ticks.map(v=>`<line x1="${left}" y1="${y(v)}" x2="${width-right}" y2="${y(v)}" class="rd-gridline"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${esc(format(v))}</text>`).join('');
 let lines='';
 for(const s of visible){
  if(bar){
   const bw=Math.max(2,Math.min(categories?55:12,plotW/Math.max(s.points.length,1)*.6));
   lines+=s.points.map((p,i)=>finite(p.value)?`<rect x="${x(xof(p,i))-bw/2}" y="${Math.min(zero,y(+p.value))}" width="${bw}" height="${Math.max(1,Math.abs(y(+p.value)-zero))}" rx="2" fill="${categories?s.color:(+p.value>=0?colors.positive:colors.negative)}" opacity=".82"/>`:'').join('');
  }else{
   let d='',drawing=false,run=[],runs=[];
   for(const [i,p] of s.points.entries()){
    if(!finite(p.value)){drawing=false;if(run.length)runs.push(run);run=[];continue;}
    const point=[x(xof(p,i)),y(+p.value)];run.push(point);
    d+=(drawing?'L':'M')+point[0].toFixed(2)+','+point[1].toFixed(2)+' ';drawing=true;
   }
   if(run.length)runs.push(run);
   if(s.area)lines+=runs.filter(points=>points.length>1).map(points=>`<path d="M${points[0][0]},${zero} ${points.map(p=>'L'+p.join(',')).join(' ')} L${points.at(-1)[0]},${zero} Z" fill="${s.color}" fill-opacity=".12" class="rd-drawdown-area"/>`).join('');
   lines+=`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.area?1.8:2}" ${s.dash?'stroke-dasharray="'+s.dash+'"':''} stroke-linejoin="round" stroke-linecap="round"/>`;
  }
 }
 const xticks=categories?categories.map((name,i)=>`<text x="${x(i)}" y="${height-15}" text-anchor="middle">${esc(name)}</text>`).join(''):[xs[0],...(width>480?[xs[Math.floor((xs.length-1)/2)]]:[]),xs.at(-1)].filter((v,i,a)=>a.indexOf(v)===i).map((t,i,a)=>`<text x="${x(t)}" y="${height-15}" text-anchor="${i===0?'start':i===a.length-1?'end':'middle'}">${new Date(t).toISOString().slice(0,10)}</text>`).join('');
 const legend=showLegend?[...new Map(series.map(s=>[s.name,s])).values()].map(s=>`<button type="button" data-rd-series="${esc(s.name)}" aria-pressed="${!s.hidden}" class="${s.hidden?'is-hidden':''}"><i style="${s.dash?'background:transparent;border-top:2px dashed '+s.color:'background:'+s.color}"></i>${esc(s.name)}</button>`).join(''):'';
 const overlay=hasExcess&&excessVisible?excessSvg(excess.points,{x:date=>x(Date.parse(date)),top,bottom:top+plotH,left,right:width-right}).markup:'';
 const excessControls=hasExcess?`<div class="rd-excess-controls" title="${esc(EXCESS_METHOD)}"><label><input type="checkbox" data-rd-excess-visible ${excessVisible?'checked':''}><i></i>累计超额 · 右轴</label>${excessChoices.length>1?`<select data-rd-excess-choice aria-label="选择灰色超额对应策略">${excessChoices.map((item,index)=>`<option value="${index}" ${index===excessIndex?'selected':''}>${esc(item.name)}</option>`).join('')}</select>`:''}</div>`:'';
 host.innerHTML=`${legend?`<div class="rd-legend">${legend}</div>`:''}${excessControls}<div class="rd-chart-canvas"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}" style="height:${height}px"><title>${esc(label)}</title>${grid}${overlay}<line x1="${left}" y1="${zero}" x2="${width-right}" y2="${zero}" class="rd-zero"/>${lines}${xticks}<line class="rd-crosshair" y1="${top}" y2="${top+plotH}" style="display:none"/></svg><div class="rd-chart-tip" hidden></div></div>`;
 remember();
 const redraw=()=>{remember();drawResearchChart(host,{series,categories,format,bar,reference,label,showLegend,height,excessChoices,excessIndex,excessVisible});};
 host.querySelector('[data-rd-excess-visible]')?.addEventListener('change',event=>{excessVisible=event.target.checked;redraw();});
 host.querySelector('[data-rd-excess-choice]')?.addEventListener('change',event=>{excessIndex=+event.target.value;redraw();});
 host.querySelectorAll('[data-rd-series]').forEach(button=>button.onclick=()=>{
  const matches=series.filter(s=>s.name===button.dataset.rdSeries),willHide=!matches[0].hidden;
  if(willHide&&new Set(visible.map(s=>s.name)).size===1)return;
  matches.forEach(s=>s.hidden=willHide);redraw();
 });
 const svg=host.querySelector('svg'),tip=host.querySelector('.rd-chart-tip'),cross=host.querySelector('.rd-crosshair');
 svg.onpointermove=event=>{
  const rect=svg.getBoundingClientRect(),px=(event.clientX-rect.left)*width/rect.width;
  if(px<left||px>width-right){tip.hidden=true;cross.style.display='none';return;}
  const target=lowX+(px-left)/plotW*(highX-lowX),nearest=xs.reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a,xs[0]);
  const entries=visible.map(s=>{const i=categories?nearest:s.points.findIndex(p=>Date.parse(p.date)===nearest),p=s.points[i];return p&&finite(p.value)?{s,p}:null;}).filter(Boolean);
  if(!entries.length){tip.hidden=true;return;}
  cross.setAttribute('x1',x(nearest));cross.setAttribute('x2',x(nearest));cross.style.display='';
  const excessPoint=hasExcess&&excessVisible?excess.points.find(p=>Date.parse(p[0])===nearest&&finite(p[1])):null;
  tip.innerHTML=`<b>${esc(categories?categories[nearest]:new Date(nearest).toISOString().slice(0,10))}</b>${entries.map(({s,p})=>`<span><i style="background:${s.color}"></i>${esc(s.name)}<strong>${esc(format(p.value))}</strong></span>`).join('')}${excessPoint?`<span class="rd-excess-tip"><i style="background:#8a929a"></i>${esc(excess.name)}超额<strong>${pct(excessPoint[1])}</strong></span>`:''}`;
  tip.hidden=false;tip.style.left=Math.max(0,Math.min(x(nearest)+10,width-tip.offsetWidth-4))+'px';tip.style.top='14px';
 };
 svg.onpointerleave=()=>{tip.hidden=true;cross.style.display='none';};
}

function annualTable(rows,metadata){
 if(!rows.length)return empty('暂无年度结果');
 const fields=[['RankIC',r=>pct(r.RankIC)],['RankICIR',r=>number(r.RankICIR,3)],['未来回撤<br>RankIC',r=>pct(r.drawdown_IC)],['年化收益<br>组合 / 同类',r=>pair(r.long_annual,r.benchmark_annual)],['年化波动<br>组合 / 同类',r=>pair(r.long_vol,r.benchmark_vol)],['夏普<br>组合 / 同类',r=>pair(r.long_sharpe,r.benchmark_sharpe,v=>number(v))],['最大回撤<br>组合 / 同类',r=>pair(r.long_mdd,r.benchmark_mdd)],['年化超额',r=>finite(r.excess_bp)?number(r.excess_bp,1)+' bp':'—'],['自然月超额胜率',r=>`${pct(r.monthly_excess_win)}<small>${number(r.monthly_win_n,0)} / ${number(r.monthly_comparable_n,0)} 月</small>`],['双边换手',r=>pct(r.turnover)]];
 return `<div class="rd-table-wrap"><table class="rd-annual"><thead><tr><th>年份 / 实际区间</th>${fields.map(([label])=>`<th>${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>{const year=String(row.year||row.period||''),part=(row.start?.startsWith(year)&&row.start.slice(5,7)!=='01')||(row.end?.startsWith(year)&&row.end.slice(5,7)!=='12');return `<tr${year==='2022'?' class="rd-stress-year"':''}><td><b>${esc(year)}</b>${part?'<span class="rd-partial">部分年度</span>':''}<small>${esc(row.start||'—')}<br>${esc(row.end||'—')}</small></td>${fields.map(([,format])=>`<td>${format(row)}</td>`).join('')}</tr>`;}).join('')}</tbody></table></div><p class="rd-caption">IC按信号年份统计，组合绩效按收益年份统计。</p>`;
}

export async function renderFactorDetail(container,payload,{definition,onAddFactor,onOpenFund}={}){
 if(!container)return;
 renderLifecycles.get(container)?.();
 let active=true;
 const available=payload.available_period;
 const id='rd-'+(++serial),s={...payload.summary,...available?.summary},metadata=payload.metadata||{},allSegments=payload.nav_segments||[],navSegments=available?allSegments.filter((segment,index)=>index===available.segment_index):allSegments,ic=payload.ic_series||[];
 const originalAnnual=payload.annual||payload.summary?.annual||[],annual=available?.annual?available.annual.map(row=>({...originalAnnual.find(item=>String(item.year||item.period)===String(row.year||row.period)),...row})):originalAnnual;
 const inShownPeriod=row=>!available||(row.start>=available.start&&row.end<=available.end);
 let holdings=(payload.holdings||[]).filter(inShownPeriod),namesLoaded=!payload.holdings_url,holdingsBusy=false,range='all',riskMode='relative',icMode='RankIC';
 const title=payload.name||s.name||'因子组合检验',dataset=datasets[payload.dataset]||s.pool||'',latest=navSegments.at(-1)?.end||s.end;
 const directionText=metadata.display_direction===1?' · 高值组':metadata.display_direction===-1?' · 低值组':'';
 const groupCount=Number(s.group_count||metadata.group_count||payload.groups?.length||(payload.dataset==='short_all'?5:10));
 const groupRows=payload.groups?.length?payload.groups:Array.from({length:groupCount},(_,i)=>({group:'Q'+(i+1),mean_return:s['q'+(i+1)]}));
 const hasComparison=!!payload.comparison;
 container.classList.add('research-detail-panel');
 container.innerHTML=`<div class="rd-titlebar"><div><span class="rd-eyebrow">${esc(dataset)} · ${esc(payload.key?.startsWith('factor_')?payload.key:'自定义多因子')}${directionText}</span><h3>${esc(title)}</h3><p>${esc(s.start||navSegments[0]?.start||'—')} 至 ${esc(latest||'—')} · 月度选基 · 同类平均基准 · ${metadata.return_treatment==='adjusted'?'异常周调整':'原始观测'}</p></div><div class="rd-title-actions">${onAddFactor&&payload.key?.startsWith('factor_')?'<button type="button" class="primary" data-rd-add>加入多因子组合</button>':''}<button type="button" data-rd-export>导出明细</button></div></div>
 ${factorDefinition(definition)}
 ${available?`<p class="rd-inspection-note">收益与风险展示最长连续可比区间：<b>${esc(available.start)} 至 ${esc(available.end)}</b>。IC、ICIR和分组检验仍使用全部有效信号。</p>`:''}
 ${hasComparison?'<div class="rd-result-tabs" role="tablist" aria-label="多因子结果"><button type="button" role="tab" aria-selected="true" data-rd-tab="comparison" class="active">同池同只数对照</button><button type="button" role="tab" aria-selected="false" data-rd-tab="inspection">组合独立检验</button></div><div data-rd-comparison></div>':''}
 <div data-rd-inspection${hasComparison?' hidden':''}>
 ${hasComparison?'<p class="rd-inspection-note">此处保留组合自身完整因子样本的检验结果；“同池同只数对照”另取所有策略均有评分的共同基金池。</p>':''}
 <div class="rd-stat-grid">${metric('收益 RankIC',pct(s.RankIC),`${number(s.periods,0)} 个有效信号`)}${metric('RankICIR',number(s.RankICIR,3),'均值 / 样本标准差')}${metric('分组单调性',number(s.monotonicity,3),`Q1 低分 → Q${groupCount} 高分`)}${metric('未来回撤 RankIC',pct(s.drawdown_IC),'未来12周回撤损失')}${metric('年化收益',pair(s.long_annual,s.benchmark_annual),'组合 / 同类平均')}${metric('年化波动',pair(s.long_vol,s.benchmark_vol),'组合 / 同类平均')}${metric('夏普比率',pair(s.long_sharpe,s.benchmark_sharpe,v=>number(v)),'组合 / 同类平均')}${metric('最大回撤',pair(s.long_mdd,s.benchmark_mdd),'组合 / 同类平均')}</div>
 <div class="rd-plot-controls"><span>走势图范围</span><div>${[['all','全部'],['3y','近3年'],['1y','近1年']].map(([key,label])=>`<button type="button" data-rd-range="${key}" class="${key==='all'?'active':''}">${label}</button>`).join('')}</div><small>指标区间不随图表缩放改变</small></div>
 <div class="rd-chart-grid"><section class="rd-chart-card"><div class="rd-chart-head"><h4>因子选基净值 · 同类对照</h4></div><div id="${id}-nav" class="rd-chart"></div><p class="rd-caption" id="${id}-nav-note"></p></section>
 <section class="rd-chart-card"><div class="rd-chart-head"><h4>超额与回撤</h4><div class="rd-switch"><button type="button" data-rd-risk="relative" class="active">相对净值</button><button type="button" data-rd-risk="drawdown">回撤</button></div></div><div id="${id}-risk" class="rd-chart"></div><p class="rd-caption" id="${id}-risk-note"></p></section>
 <section class="rd-chart-card"><div class="rd-chart-head"><h4>预测能力的时间变化</h4><div class="rd-switch"><button type="button" data-rd-ic="RankIC" class="active">逐期 RankIC</button><button type="button" data-rd-ic="rolling_icir">滚动 RankICIR</button></div></div><div id="${id}-ic" class="rd-chart"></div><p class="rd-caption" id="${id}-ic-note"></p></section>
 <section class="rd-chart-card"><div class="rd-chart-head"><h4>${groupCount}组未来12周收益</h4><span>低分 → 高分</span></div><div id="${id}-groups" class="rd-chart"></div><p class="rd-caption">每期${groupCount}组均可比的平均预测收益，${number(s.group_periods,0)} 期；Q${groupCount} − Q1：<b>${pct(s.top_minus_bottom??s['q'+groupCount+'_minus_q1'])}</b>。</p>${groupRows.some(g=>finite(g.mean_n))?`<div class="rd-group-coverage">${groupRows.map(g=>`<span title="每期有效样本 ${number(g.min_n,0)}–${number(g.max_n,0)} 只"><b>${esc(g.group)}</b> ${number(g.mean_n,1)}只</span>`).join('')}</div><p class="rd-caption">各组平均有效样本数；悬停查看最少与最多只数。${s.small_group_periods?`有 ${number(s.small_group_periods,0)} 期包含不足3只的组，请结合覆盖解读。`:''}</p>`:''}</section></div>
 <section class="rd-annual-section"><div class="rd-section-title"><h4>分年度表现</h4><span>2022年单独突出；首末不足一年标明实际区间</span></div>${annualTable(annual,metadata)}</section>
 <details class="rd-holdings"><summary>查看逐期选基名单与换手 <span>${holdings.length} 个调仓期</span></summary><div class="rd-holding-controls"><label>信号日期 <select data-rd-signal>${[...holdings].reverse().map((row,i)=>`<option value="${holdings.length-i-1}">${esc(row.signal)} · ${number(row.N,0)} 只</option>`).join('')}</select></label><button type="button" data-rd-holdings-export>导出本期名单</button></div><div data-rd-holdings-content></div></details>
 <details class="rd-method"><summary>检验设置</summary><dl>${[['收益处理',metadata.return_policy||'原始观测'],['组合构造',payload.formula],['有效截面覆盖率',pct(s.coverage)],['预测目标',metadata.target],['预处理',metadata.preprocess],['选基与持有',metadata.selection],['ICIR',metadata.icir]].filter(([,v])=>v).map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></details></div>`;
 const $=selector=>container.querySelector(selector);
 if(onAddFactor)$('[data-rd-add]')?.addEventListener('click',()=>onAddFactor(payload.key));
 const peerScope=['pure_rate','pure_credit','pure_mix_style','pure_mix_type'].includes(payload.dataset);
 if(peerScope)container.querySelectorAll('.rd-chart-card h4')[3].textContent=groupCount+'组未来12周超额收益';
 $('[data-rd-export]').onclick=()=>download((peerScope?dataset.replace('：','_')+'_':'')+title+'_逐期预测.csv',[['信号日期','RankIC','回撤RankIC','有效产品数','截面覆盖率','滚动12期RankICIR'],...ic.map(row=>[row.date,row.RankIC,row.drawdown_IC,row.n,row.coverage,row.rolling_icir])]);
 function displayedSegments(){
  let cutoff='';if(range!=='all'&&latest){const date=new Date(latest+'T00:00:00Z');date.setUTCFullYear(date.getUTCFullYear()-Number(range[0]));cutoff=date.toISOString().slice(0,10);}
  return navSegments.map(segment=>{
   const points=(segment.points||[]).filter(p=>!cutoff||p.date>=cutoff),first=points[0];
   return {...segment,points:points.map(point=>({...point,long:point.long/first.long,benchmark:point.benchmark/first.benchmark,relative:(point.long/first.long)/(point.benchmark/first.benchmark)}))};
  }).filter(segment=>segment.points.length);
 }
 function drawCharts(){
  if(!active||!$('#'+id+'-nav')||$('[data-rd-inspection]').hidden)return;
  const segments=displayedSegments(),series=(key,name,color,transform=v=>v)=>segments.map(segment=>({name,color,points:segment.points.map(p=>({date:p.date,value:finite(p[key])?transform(+p[key]):null}))}));
  const excessPoints=segments.flatMap((segment,index)=>[...(index?[[segment.points[0].date,null]]:[]),...segment.points.map(p=>[p.date,p.relative-1])]);
  chart($('#'+id+'-nav'),{series:[...series('long','选基组合',colors.long),...series('benchmark','同类平均',colors.benchmark)],excessChoices:[{name:'选基组合',points:excessPoints}],format:v=>number(v,3),reference:1,label:'因子选基组合与同类平均净值及累计超额'});
  const gaps=payload.coverage?.gap_legs||s.gap_periods||0;
  $('#'+id+'-nav-note').textContent=navSegments.length>1?`${navSegments.length} 个连续可比区间分别从1起算，缺口处断开；上方不拼接全期绩效。`:gaps?`完整历史含 ${gaps} 个缺口持有期；这里只画有连续净值的区间，从1起算，不代表全期累计净值。`:'期初等权、持有期内自然漂移；曲线与同类平均使用共同真实周端点。';
  if(riskMode==='relative'){
   chart($('#'+id+'-risk'),{series:series('relative','组合 / 同类 − 1',colors.relative,v=>v-1),reference:0,label:'相对净值收益'});
   $('#'+id+'-risk-note').textContent='相对净值＝组合净值 ÷ 同类平均净值；图中展示相对净值减1。';
  }else{
   chart($('#'+id+'-risk'),{series:[...series('long_drawdown','组合回撤','#b56a58',v=>-v).map(s=>({...s,area:true})),...series('benchmark_drawdown','同类回撤','#8a929a',v=>-v).map(s=>({...s,dash:'5 4'}))],reference:0,label:'组合与同类回撤：暖色向下填充与灰色虚线'});
   $('#'+id+'-risk-note').textContent='暖色面积为组合回撤，灰色虚线为同类回撤；离零线越远，损失越深。回撤从各连续区间历史高点计算。';
  }
  let cutoff='';if(range!=='all'&&latest){const date=new Date(latest+'T00:00:00Z');date.setUTCFullYear(date.getUTCFullYear()-Number(range[0]));cutoff=date.toISOString().slice(0,10);}
  const icPoints=ic.filter(p=>!cutoff||p.date>=cutoff).map(p=>({date:p.date,value:p[icMode]}));
  chart($('#'+id+'-ic'),{series:[{name:icMode==='RankIC'?'逐期 RankIC':'滚动12期 RankICIR',color:icMode==='RankIC'?colors.positive:colors.ir,points:icPoints}],format:icMode==='RankIC'?pct:v=>number(v),bar:icMode==='RankIC',reference:0,label:icMode==='RankIC'?'逐月信号的未来12周收益秩相关':'连续12个信号的RankIC均值除样本标准差'});
  $('#'+id+'-ic-note').textContent=icMode==='RankIC'?'每个点对应一个月末信号与未来12周收益的秩相关；红色正相关，绿色负相关。':'连续12个信号全部有效时，计算RankIC均值 / 样本标准差；不年化，与上方全期RankICIR分开。';
  const groupMetric=peerScope?'平均未来12周超额收益':'平均未来12周收益';
  chart($('#'+id+'-groups'),{series:[{name:groupMetric,color:'#4088b6',points:groupRows.map(g=>({value:g.mean_return}))}],categories:groupRows.map(g=>g.group),format:pct,bar:true,reference:0,label:groupCount+'组'+groupMetric,showLegend:false});
 }
 container.querySelectorAll('[data-rd-range]').forEach(button=>button.onclick=()=>{range=button.dataset.rdRange;container.querySelectorAll('[data-rd-range]').forEach(b=>b.classList.toggle('active',b===button));drawCharts();});
 container.querySelectorAll('[data-rd-risk]').forEach(button=>button.onclick=()=>{riskMode=button.dataset.rdRisk;container.querySelectorAll('[data-rd-risk]').forEach(b=>b.classList.toggle('active',b===button));drawCharts();});
 container.querySelectorAll('[data-rd-ic]').forEach(button=>button.onclick=()=>{icMode=button.dataset.rdIc;container.querySelectorAll('[data-rd-ic]').forEach(b=>b.classList.toggle('active',b===button));drawCharts();});
 function selectedHolding(){return holdings[Number($('[data-rd-signal]').value)];}
 function renderHolding(){
  const row=selectedHolding(),target=$('[data-rd-holdings-content]');
  if(!row){target.innerHTML=empty('暂无可用持仓名单');return;}
  const codes=Array.isArray(row.top_codes)?row.top_codes:typeof row.top_codes==='string'?row.top_codes.split('|').filter(Boolean):[];
  target.innerHTML=`<div class="rd-holding-summary"><span>实际持有 <b>${esc(row.start)} 至 ${esc(row.end)}</b></span><span>只数 <b>${number(row.N,0)}</b></span><span>双边换手 <b>${pct(row.turnover)}</b></span>${row.gap?'<span class="rd-gap">本期存在净值缺口</span>':''}</div>${codes.length?`<div class="rd-codes">${codes.map(code=>`<button type="button" data-rd-fund="${esc(code)}"${onOpenFund?'':' disabled'}>${esc(code)}</button>`).join('')}</div>`:empty(holdingsBusy?'正在载入完整选基名单…':namesLoaded?'该期无可展示名单':'展开后读取完整名单')}`;
  target.querySelectorAll('[data-rd-fund]').forEach(button=>button.onclick=()=>onOpenFund?.(button.dataset.rdFund));
 }
 async function loadHoldings(){
  if(namesLoaded||holdingsBusy)return;holdingsBusy=true;renderHolding();
  try{const response=await fetch(payload.holdings_url);if(!response.ok)throw Error('名单读取失败');const loaded=await response.json();if(!active)return;const rows=Array.isArray(loaded)?loaded:loaded.holdings;if(!Array.isArray(rows))throw Error('名单数据格式不完整');holdings=rows.filter(inShownPeriod);namesLoaded=true;}
  catch(error){if(active)$('[data-rd-holdings-content]').innerHTML=empty(error.message+'，请收起后重试。');}
  finally{holdingsBusy=false;if(active&&namesLoaded)renderHolding();}
 }
 $('.rd-holdings').addEventListener('toggle',()=>{if($('.rd-holdings').open){renderHolding();loadHoldings();}});
 $('[data-rd-signal]').onchange=renderHolding;
 $('[data-rd-holdings-export]').onclick=async()=>{await loadHoldings();const row=selectedHolding();if(!row||!namesLoaded)return;const codes=Array.isArray(row.top_codes)?row.top_codes:typeof row.top_codes==='string'?row.top_codes.split('|'):[];download(title+'_'+row.signal+'_持仓.csv',[['信号日期','持有开始','持有结束','基金代码','期初权重'],...codes.map(code=>[row.signal,row.start,row.end,code,row.N?1/row.N:null])]);};
 const comparisonView=hasComparison?renderStrategyComparison($('[data-rd-comparison]'),payload.comparison,{chart}):null;
 container.querySelectorAll('[data-rd-tab]').forEach(button=>button.onclick=()=>{
  const compare=button.dataset.rdTab==='comparison';$('[data-rd-comparison]').hidden=!compare;$('[data-rd-inspection]').hidden=compare;
  container.querySelectorAll('[data-rd-tab]').forEach(tab=>{tab.classList.toggle('active',tab===button);tab.setAttribute('aria-selected',String(tab===button));});
  if(compare)comparisonView?.redraw?.();else drawCharts();
 });
 drawCharts();
 let lastWidth=container.clientWidth,frame;
 const observer=new ResizeObserver(()=>{if(!container.isConnected||!$('#'+id+'-nav')){observer.disconnect();return;}if(Math.abs(container.clientWidth-lastWidth)<1)return;lastWidth=container.clientWidth;cancelAnimationFrame(frame);frame=requestAnimationFrame(drawCharts);});
 observer.observe(container);
 const dispose=()=>{active=false;observer.disconnect();cancelAnimationFrame(frame);comparisonView?.dispose?.();};
 renderLifecycles.set(container,dispose);
 return {dispose};
}
