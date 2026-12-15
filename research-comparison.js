const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=v=>v!==null&&v!==undefined&&Number.isFinite(+v);
const num=(v,d=2)=>finite(v)?(+v).toFixed(d):'—',pct=v=>finite(v)?num(+v*100)+'%':'—';
const palette=['#125e9d','#d08c31','#24968e','#795ab0','#b64d62','#6a8799','#998049','#509862'];

export function renderStrategyComparison(host,comparison,{chart}={}){
 const strategies=comparison?.strategies||[];
 if(!strategies.length){host.innerHTML=`<div class="rd-empty">${esc(comparison?.error||comparison?.message||'所选区间缺少共同可比评分，暂无完整策略对照。')}</div>`;return {dispose(){}};}
 let range='all',year='all',disposed=false;
 const main=strategies.find(item=>item.role==='composite'||item.id==='composite')||strategies[0];
 const names=new Map(strategies.map((item,i)=>[item.id,item.id==='composite'?'多因子组合':item.id==='original'?item.name:`单因子${strategies.filter(x=>x.id!=='original'&&x.id!=='composite').findIndex(x=>x.id===item.id)+1} · ${item.name}`]));
 const latest=main.nav_segments?.at(-1)?.end||main.summary?.end;
 const years=[...new Set(strategies.flatMap(item=>(item.annual||[]).map(row=>String(row.year||row.period))))].sort();
 host.innerHTML=`<div class="rd-comparison-intro"><h4>多因子、组成单因子与原方案</h4><p>同一基金池、同一只数、同一调仓日；所有曲线在共同真实区间归一，基准为同类平均。</p></div><div class="rd-plot-controls"><span>净值图区间</span><div>${[['all','全部'],['3y','近3年'],['1y','近1年']].map(([key,label])=>`<button data-comparison-range="${key}" class="${key==='all'?'active':''}">${label}</button>`).join('')}</div></div><div class="rd-comparison-nav rd-chart"></div><p class="rd-caption">灰色面积为当前关注策略相对同类平均的累计超额，使用右轴；可切换策略或关闭阴影。图例可显示或隐藏净值线。</p><div class="rd-comparison-performance"><div class="rd-section-title"><h4>同区间绩效对照</h4><label>评价区间 <select data-comparison-year><option value="all">全期</option>${years.map(value=>`<option>${esc(value)}</option>`).join('')}</select></label></div><div class="rd-comparison-metrics"></div></div><details class="rd-method" open><summary>共同样本与原方案口径</summary><p>${esc(comparison.method||'全部策略以相同候选基金重新排名选基。')}</p><p>${esc(typeof comparison.baseline==='string'?comparison.baseline:comparison.baseline?.description||comparison.baseline?.name||'')}</p><div class="rd-comparison-coverage"></div></details>`;
 const $=selector=>host.querySelector(selector);
 function segmentsFor(item){
  let cutoff='';if(range!=='all'&&latest){const date=new Date(latest+'T00:00:00Z');date.setUTCFullYear(date.getUTCFullYear()-+range[0]);cutoff=date.toISOString().slice(0,10);}
  return (item.nav_segments||[]).map(segment=>{
   const values=segment.points.filter(point=>!cutoff||point.date>=cutoff),first=values[0];
   return {...segment,points:values.map(point=>({...point,long:point.long/first.long,benchmark:point.benchmark/first.benchmark}))};
  }).filter(segment=>segment.points.length);
 }
 function draw(){
  if(disposed||!host.isConnected)return;
  const series=[],excessChoices=[];
  strategies.forEach((item,index)=>{
   const segments=segmentsFor(item),name=names.get(item.id),color=item.id==='original'?'#b2485c':palette[index%palette.length];
   series.push(...segments.map(segment=>({name,color,points:segment.points.map(p=>({date:p.date,value:p.long}))})));
   excessChoices.push({name,points:segments.flatMap((segment,i)=>[...(i?[[segment.points[0].date,null]]:[]),...segment.points.map(p=>[p.date,p.long/p.benchmark-1])])});
  });
  series.push(...segmentsFor(main).map(segment=>({name:'同类平均',color:'#707a83',points:segment.points.map(p=>({date:p.date,value:p.benchmark}))})));
  chart($('.rd-comparison-nav'),{series,excessChoices,reference:1,format:v=>num(v,3),height:340,label:'多因子组合、组成单因子、原方案与同类平均净值'});
 }
 function renderMetrics(){
  const fields=[['年化收益','long_annual',pct],['年化超额','excess_bp',v=>finite(v)?num(v,1)+' bp':'—'],['年化波动','long_vol',pct],['夏普','long_sharpe',num],['最大回撤','long_mdd',pct],['相对净值回撤','relative_mdd',pct],['月度超额胜率','monthly_excess_win',pct],['双边换手','turnover',pct]];
  const performance=item=>year==='all'?item.summary||{}:(item.annual||[]).find(row=>String(row.year||row.period)===year)||{};
  const rows=[...strategies.map(item=>({item,stats:performance(item)})),{item:{id:'benchmark',name:'同类平均'},stats:performance(main)}];
  $('.rd-comparison-metrics').innerHTML=`<div class="rd-table-wrap"><table class="rd-comparison-table"><thead><tr><th>策略 / 实际区间</th>${fields.map(([name])=>`<th>${name}</th>`).join('')}</tr></thead><tbody>${rows.map(({item,stats})=>`<tr class="${item.id==='composite'?'rd-comparison-main':''}"><th>${esc(names.get(item.id)||item.name)}<small>${esc(stats.start||'—')} 至 ${esc(stats.end||'—')}</small></th>${fields.map(([,key,format])=>{
   let value=stats[key];if(item.id==='benchmark')value=key.startsWith('long_')?stats[key.replace('long_','benchmark_')]:null;
   return `<td>${format(value)}${key==='monthly_excess_win'&&item.id!=='benchmark'?`<small>${num(stats.monthly_win_n,0)} / ${num(stats.monthly_comparable_n,0)} 月</small>`:''}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>`;
 }
 const coverage=comparison.coverage||{},gap=main.coverage||{};
 $('.rd-comparison-coverage').innerHTML=`${finite(coverage.common_min_n)?`<p>共同评分样本：每期 ${coverage.common_min_n}–${coverage.common_max_n} 只；原因子完整样本 ${coverage.factor_complete_min_n}–${coverage.factor_complete_max_n} 只。共同可比 ${coverage.comparable_signals} / ${coverage.signals} 期。</p>`:''}${coverage.shared_gap_periods||gap.missing_weeks||gap.discontinuities?`<p>存在缺失周或不连续区间，所有策略在相同位置断开；全期绩效不跨缺口拼接。</p>`:''}<p>原方案按历史冻结分数在共同池中重选，图中不是旧组合名单的历史实绩。组成单因子采用本次指定的取值方向。</p>${comparison.baseline?.formula?`<p>${esc(comparison.baseline.formula)}</p>`:''}${comparison.baseline?.adaptation?`<p>${esc(comparison.baseline.adaptation)}</p>`:''}`;
 host.querySelectorAll('[data-comparison-range]').forEach(button=>button.onclick=()=>{range=button.dataset.comparisonRange;host.querySelectorAll('[data-comparison-range]').forEach(b=>b.classList.toggle('active',b===button));draw();});
 $('[data-comparison-year]').onchange=event=>{year=event.target.value;renderMetrics();};
 draw();renderMetrics();
 let width=host.clientWidth,frame;
 const observer=new ResizeObserver(()=>{if(disposed||!host.isConnected){observer.disconnect();return;}if(host.clientWidth!==width){width=host.clientWidth;cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);}});observer.observe(host);
 return {redraw:draw,dispose(){disposed=true;observer.disconnect();cancelAnimationFrame(frame);}};
}
