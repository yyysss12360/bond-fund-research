import {trackingChips,trackingKeys} from './recent-tracking.js';
import {matchesFund, findExactFund} from './fund-match.js';
import {holdingExperience} from './holding-analysis.mjs';
import {sharpeFromPairs} from './sharpe-protocol.js';
import {projectGrade,projectRating,gradeDescription,scoreDisplay} from './ratings.js';
import {tagHintAttributes} from './tag-hints.js';
import {combinedChart,bindChartTooltips} from './detail.js';
import {SINGLE_HOLDER_UNDISCLOSED,getInvestability,investabilityLabel,investabilityHintAttributes,orderedTags,tagDescription,noHolderGe20,holderConflict,concentrationDate} from './screener.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(x,n=2)=>x==null||!Number.isFinite(+x)?'—':(+x).toFixed(n),pct=x=>x==null?'—':num(x*100)+'%',colors=['#175caa','#df8534','#219c88','#8a69bb','#ce657f'];
import {readJSON,showFailure} from './resources.js';
function loadMarkets(){
 return readJSON('data/pk_market_returns.json',{retain:true}).catch(()=>null);
}
let context,range='3y',query='',version=0;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function marketCurve(rows, periods, name, color, drawdownColor, dash){
 // Carry actual matched weekly returns through fund observation gaps, retaining
 // the most widely covered route to each endpoint until the next common NAV.
 let previous=new Map([[rows[0].date,1]]);
 const points=[[rows[0].date,1]];
 for(const row of rows.slice(1)){
  const next=new Map(),coverage=new Map();
  for(const [start,end,ret,n] of periods[row.week]||[]){
   if(!previous.has(start)||n<=(coverage.get(end)||0))continue;
   next.set(end,previous.get(start)*(1+ret));
   coverage.set(end,n);
  }
  const value=row.date?next.get(row.date):null;
  points.push([row.date||row.week,value??null]);
  previous=finite(value)?new Map([[row.date,value]]):next;
 }
 return {name,color,drawdownColor,dash,marketReference:true,points};
}
function commonPerformance(fs,months,markets){
 const maps=fs.map(f=>new Map((f.nav||[]).map(p=>[p[0],p]))),latest=fs.map(f=>(f.nav||[]).filter(p=>finite(p[1])&&p[1]>0&&p[2]).at(-1)?.[0]);
 const empty={metrics:new Map(),series:[],start:null,end:null,n:0,observations:0,excluded:0,months};
 if(!fs.length||latest.some(d=>!d))return empty;
 const endWeek=latest.slice().sort()[0],cutoff=new Date(endWeek+'T00:00:00Z');cutoff.setUTCMonth(cutoff.getUTCMonth()-months);
 const weeks=[...new Set(fs.flatMap(f=>(f.nav||[]).map(p=>p[0])))].filter(w=>Date.parse(w)>=cutoff.getTime()&&w<=endWeek).sort();
 let rows=weeks.map(week=>{const points=maps.map(m=>m.get(week)),date=points[0]?.[2],valid=!!date&&points.every(p=>p&&finite(p[1])&&p[1]>0&&p[2]===date);return {week,date:valid?date:null,values:valid?points.map(p=>p[1]):null}});
 const first=rows.findIndex(row=>row.values),last=rows.findLastIndex(row=>row.values);if(first<0||last<=first)return empty;
 rows=rows.slice(first,last+1);const visible=rows.filter(row=>row.values),start=rows[0].date,end=rows.at(-1).date,days=(Date.parse(end)-Date.parse(start))/86400000;
 if(days<=0)return empty;
 const pairs=[];for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i];if(a.values&&b.values&&Date.parse(b.week)-Date.parse(a.week)<=8*86400000&&b.date>a.date)pairs.push([a,b])}
 const n=pairs.length,excluded=rows.length-1-n,fullWindow=Date.parse(start)-cutoff.getTime()<=14*86400000&&excluded===0;
 const metrics=new Map(fs.map((f,index)=>{
  const returns=pairs.map(([a,b])=>b.values[index]/a.values[index]-1),ret=rows.at(-1).values[index]/rows[0].values[index]-1,annual=Math.pow(1+ret,365.25/days)-1;
  let peak=visible[0].values[index],mdd=0;for(const row of visible){peak=Math.max(peak,row.values[index]);mdd=Math.max(mdd,1-row.values[index]/peak)}
  const mean=n?returns.reduce((a,b)=>a+b,0)/n:null,vol=n>=2?Math.sqrt(returns.reduce((sum,r)=>sum+(r-mean)**2,0)/(n-1)*52):null,down=n?Math.sqrt(returns.reduce((sum,r)=>sum+Math.min(0,r)**2,0)/n*52):null;
  return[f.id,{ret,annual,mdd,vol,down,sharpe:sharpeFromPairs(returns,pairs.map(([a,b])=>[a.date,b.date])),calmar:mdd>0?annual/mdd:null,start,end,n,observations:visible.length,excluded,full_window:fullWindow,requested_months:months}];
 }));
 const series=fs.map((f,index)=>({name:f.name,color:colors[index],points:rows.map(row=>[row.date||row.week,row.values?.[index]??null])}));
 const excessChoices=fs.map((f,index)=>{const comparisons=new Map((f.comparison?.points||[]).map(p=>[p[0],p])),column=f.type==='一级债基'?3:2,base=comparisons.get(rows[0].week),initial=rows[0].values[index];
  return {name:f.name,fundPoints:series[index].points,benchmarkName:f.type==='一级债基'?'一级债基平均':f.style+'平均',benchmarkPoints:rows.map(row=>{const point=comparisons.get(row.week),same=!!row.values&&finite(point?.[1])&&finite(base?.[1])&&base[1]>0&&Math.abs(point[1]/base[1]-row.values[index]/initial)<2e-6;return[row.date||row.week,same?point[column]:null]})};});
 const families=[['纯债','纯债产品全市场平均','#475569','#536273','7 4']];
 if(fs.some(f=>f.type==='一级债基'))families.push(['一级债基','一级债基全市场平均','#935d13','#966e3b','2 4']);
 const missingMarkets=[];
 for(const [family,name,color,drawdownColor,dash] of families){
  const curve=marketCurve(rows,markets?.[family]||{},name,color,drawdownColor,dash);
  if(curve.points.filter(p=>finite(p[1])).length>1)series.push(curve);
  else missingMarkets.push(name);
 }
 return {metrics,series,excessChoices,missingMarkets,start,end,n,observations:visible.length,excluded,months};
}
function periodHint(m){return m?`共同区间 ${m.start} 至 ${m.end}；有效周收益 ${m.n} 个，共同端点 ${m.observations} 个；${m.full_window?'完整窗口':'可用历史'}。收益按实际天数年化；波动按样本标准差×√52；下行为零阈值、全部有效周分母；夏普采用滞后1年国债无风险收益，超额周收益均值/样本标准差×√52，至少13周；不可比周${m.excluded}个，不填值、不跨缺口。`:'缺少共同真实净值区间。'}
function scoreBasis(f,key){
  const family=f.type==='一级债基'?'primary':['中长期纯债','短债'].includes(f.type)?'pure':null;
  return family&&f.score_date&&(key==='Q'||f.score_style)?JSON.stringify([family,f.score_date,key==='Q'?null:f.score_style]):null;
}
function compareField(fs,spec){
  const marks=fs.map(()=>null),valid=fs.map((f,i)=>({f,i,value:spec.value(f)})).filter(x=>finite(x.value));
  if(valid.length<2)return {marks,note:''};
  const bases=valid.map(x=>spec.basis?spec.basis(x.f):'same');
  if(bases.some(x=>x==null)||new Set(bases).size!==1)return {marks,note:spec.note||'评分来自不同产品池、风格或日期，各自等级仍按固定颜色展示，不直接判定谁更优。'};
  const values=valid.map(x=>x.value),lo=Math.min(...values),hi=Math.max(...values);
  if(lo===hi)return {marks,note:''};
  const best=spec.direction==='low'?lo:hi,worst=spec.direction==='low'?hi:lo;
  for(const x of valid){if(x.value===best)marks[x.i]={kind:'best',label:spec.best||'较优'};else if(x.value===worst)marks[x.i]={kind:'worst',label:spec.worst||'较弱'}}
  return {marks,note:''};
}
function comparedValue(value,comparison,index,tag='span',hint=''){
  const mark=comparison?.marks[index];
  const title=[hint,comparison?.note].filter(Boolean).join(' ');
  return `<${tag} class="pk-value${mark?' pk-'+mark.kind:''}"${title?` tabindex="0" title="${esc(title)}"`:''}>${esc(value)}${mark?`<em class="pk-comparison-badge">${mark.label}</em>`:''}</${tag}>`;
}
function scoreValue(f,key,comparison,index,gradeOnly=false){const value=f[key],family=projectGrade(value),mark=comparison?.marks[index],hint=[gradeDescription(f,key),comparison?.note].filter(Boolean).join(' ');return `<span class="pk-score-value grade-${family==='未评级'?'unrated':family}" tabindex="0" title="${esc(hint)}">${gradeOnly?'':`<strong>${scoreDisplay(value)}</strong><small>分</small>`}<b class="pk-score-level">${projectRating(value)}</b>${mark?`<em class="pk-comparison-badge pk-${mark.kind}">${mark.label}</em>`:''}</span>`}
function excessHint(f){const m=f.excess_weekly_1y;return m?`跑赢周数／有效可比周数：${m.wins}／${m.n}；真实区间：${m.start||'—'} 至 ${m.end||'—'}；${m.full_window?'完整窗口':'可用观测'}；${m.benchmark} 平局不算跑赢，缺失不填零。`:'暂无超额周胜率观测。'}
function institutionHint(f){return f.institution==null?'机构持有占比未披露。':`产品全份额合计机构占比；实际报告期 ${f.institution_date||'未披露'}；来源：${f.institution_source||'未披露'}。${f.institution_evidence?.is_latest_record===false?'采用最近可核验历史值；更新的原始记录证据不足。':''}`}
function grade(f){return projectGrade(f.R)}
function status(f){return [f.channel?.subscribe,f.channel?.redeem].map(v=>v||'未披露').join(' / ')}
function corr(a,b){let bm=new Map(b.nav.map(p=>[p[0],p])),arr=[];for(let i=1;i<a.nav.length;i++){let x=a.nav[i],xp=a.nav[i-1],y=bm.get(x[0]),yp=bm.get(xp[0]);if(!y||!yp||Date.parse(x[0])<Date.parse(a.nav.at(-1)[0])-365.25*86400000)continue;if(x[1]>0&&xp[1]>0&&y[1]>0&&yp[1]>0&&x[2]===y[2]&&xp[2]===yp[2])arr.push([x[1]/xp[1]-1,y[1]/yp[1]-1])}if(arr.length<20)return null;let a0=arr.reduce((s,p)=>s+p[0],0)/arr.length,b0=arr.reduce((s,p)=>s+p[1],0)/arr.length,n=0,va=0,vb=0;for(let [x,y] of arr){n+=(x-a0)*(y-b0);va+=(x-a0)**2;vb+=(y-b0)**2}return va*vb>0?n/Math.sqrt(va*vb):null}
function overlap(a,b){if(!a.holdings.length||!b.holdings.length)return null;let da=a.holdings[0].date,db=b.holdings[0].date;if(da!==db)return null;let bm=new Map(b.holdings.map(p=>[p.order_book_id,p.weight]));return a.holdings.reduce((s,p)=>s+Math.min(p.weight||0,bm.get(p.order_book_id)||0),0)}
function findFund(term){return findExactFund(context.funds,term)}
function suggestions(){let q=query.trim().toLowerCase(),found=q?context.funds.filter(f=>matchesFund(f,q,[f.company])).slice(0,10):[];$('#pk-suggestions').innerHTML=found.map(f=>`<button data-add="${f.id}" ${context.basket.has(f.id)?'disabled':''}><span><b>${esc(f.name)}</b><small>${f.code} · ${f.type} · ${esc(f.style)} · ${f.share_count}份额</small></span><span>${context.basket.has(f.id)?'已选':'＋ 加入'}</span></button>`).join('')||(q?'<p>没有找到匹配产品，可输入6位代码或简称。</p>':'');document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{query='';context.add(b.dataset.add)})}
const holdingPeriods = [6, 12];
let selectedHoldingMonths = 6;
function holdingFields() {
  const metrics = [
    ['历史持有盈利比例', 'profit', pct],
    ['跑赢同类比例', 'beat', pct],
    ['持有收益中位数', 'median', pct],
    ['持有收益 P10', 'p10', pct],
    ['持有期间最深回撤', 'worstDD', pct],
    ['回撤修复天数中位数', 'repair', value => num(value, 0)],
    ['有效持有窗口数', 'n', String]
  ];
  return holdingPeriods.flatMap(months => {
    const sample = fund => holdingExperience(fund).find(x => x.months === months);
    return metrics.map(([label, key, format]) => {
      const meta = {holdingMonths: months};
      if (key === 'n') meta.hint = fund => {
        const x = sample(fund);
        return `观测区间 ${x.start || '—'} 至 ${x.end || '—'}。盈利窗口 ${x.wins}/${x.n}，跑赢同类 ${x.beats}/${x.paired}，回撤有效窗口 ${x.ddSamples}，期内修复 ${x.recovered}，期末未修复 ${x.unrecovered}。`;
      };
      return [label, fund => format(sample(fund)[key]), null, meta];
    });
  });
}
function holdingHeading() {
  return `<div class="pk-holding-heading"><strong>持有体验</strong><div class="pk-holding-periods" role="group" aria-label="持有期限">${holdingPeriods.map(months =>
    `<button type="button" data-holding-period="${months}" aria-pressed="${selectedHoldingMonths === months}">${months}个月</button>`
  ).join('')}</div></div><details class="pk-holding-method"><summary>计算口径</summary><p>取各基金近三年的实际周净值作为买入点，到期后取七天内首个净值。P10 为持有收益的第 10 百分位。最深回撤取有效窗口中的最大值，修复天数取期内从谷底重返前高的窗口中位数。各基金的样本区间和窗口数可在“有效持有窗口数”一行查看。</p></details>`;
}
export async function mountPK(ctx){context=ctx;let own=++version;const ids=[...ctx.basket].filter(id=>ctx.byId.has(id));
$('#app').innerHTML=`<div class="pk-page"><div class="portal-module-heading"><div><h2>基金对比</h2><p>比较所选基金的收益、回撤、风险暴露与持有条件</p></div><span class="pk-cap">${ids.length} / 5 个产品</span></div><section class="panel pk-picker"><div class="pk-search"><label for="pk-search">搜索基金名称或代码</label><input id="pk-search" placeholder="例如：006842 / 华夏纯债" value="${esc(query)}" autocomplete="off"><div id="pk-suggestions" class="pk-suggestions"></div></div><div class="pk-bulk"><label for="pk-codes">一次添加多个基金</label><div><input id="pk-codes" placeholder="用空格、逗号或分号分隔代码"><button id="pk-add-codes" class="primary">添加对比</button></div><small>关联份额自动识别为同一产品；最多5个产品。</small></div><button id="pk-return">从筛选表选择</button></section><div id="pk-body"><div class="panel empty">${ids.length?'正在读取基金详情…':'输入基金名称或代码开始比较。已选基金将显示在这里。'}</div></div></div>`;
window.bondWorkspace?.mountPK(ids.length);
$('#pk-search').oninput=e=>{query=e.target.value;suggestions()};$('#pk-search').onkeydown=e=>{if(e.key==='Enter'){let f=findFund(e.target.value);if(f&&!ctx.basket.has(f.id)){query='';ctx.add(f.id)}}};suggestions();$('#pk-return').onclick=()=>ctx.navigate('screen');$('#pk-add-codes').onclick=()=>{let terms=$('#pk-codes').value.split(/[\s,，;；]+/).filter(Boolean),unmatched=[],added=0,duplicate=0;for(let t of terms){let f=findFund(t);if(!f){unmatched.push(t);continue}if(ctx.basket.has(f.id)){duplicate++;continue}if(ctx.basket.size>=5)break;ctx.basket.add(f.id);added++}ctx.sync();mountPK(ctx);ctx.toast(`已加入 ${added} 个产品${duplicate?'，'+duplicate+' 个重复产品已跳过':''}${unmatched.length?'；未匹配：'+unmatched.join('、'):''}`)};
if(!ids.length)return;let fs,markets;try{[fs,markets]=await Promise.all([Promise.all(ids.map(ctx.load)),ids.length>=2?loadMarkets():null])}catch(e){if(own===version&&ctx.isActive()&&$('#pk-body'))showFailure($('#pk-body'),e,()=>mountPK(ctx));return}
if(own!==version||!ctx.isActive()||!$('#pk-body'))return;
if(ids.length>=2&&!markets){
 const notice=document.createElement('div');
 notice.className='panel pk-market-reload';notice.setAttribute('role','status');
 notice.innerHTML='市场均值暂时无法读取 <button type="button">重试</button>';
 notice.querySelector('button').onclick=()=>mountPK(ctx);
 $('#pk-body').before(notice);
}
const windows=Object.fromEntries([['3m',3],['1y',12],['3y',36],['5y',60]].map(([key,months])=>[key,commonPerformance(fs,months,markets)])),metric=(f,key)=>windows[key].metrics.get(f.id);
const scoreSpec=key=>({value:f=>f[key],basis:f=>scoreBasis(f,key),direction:'high'});
const performanceRow=(label,window,key,direction='high',format=pct)=>[label,f=>format(metric(f,window)?.[key]),{value:f=>metric(f,window)?.[key],direction,...(direction==='low'?{best:'风险较低',worst:'风险较高'}:{})},{key:window+'-'+key,performance:true,hint:f=>periodHint(metric(f,window))}];
const feeSpec=key=>({value:f=>f[key],direction:'low',best:'费用较低',worst:'费用较高'});
const excessSpec={value:f=>f.excess_weekly_1y?.value,direction:'high',basis:f=>{const m=f.excess_weekly_1y;return m?.n>0?JSON.stringify([m.family,m.style,m.start,m.end,m.n,m.benchmark]):null},note:'超额胜率的基准或有效周不同，按各自可比观测展示；不直接判优劣。'};
const fields=[
 ['评分与共同区间绩效',null],
 ['近期风险提示',f=>trackingKeys(f).join('、'),null,{tracking:true}],
 ['项目综合评级',f=>projectRating(f.R),scoreSpec('R'),{score:'R',gradeOnly:true,key:'rating'}],
 ['综合评分 R',f=>scoreDisplay(f.R),scoreSpec('R'),{score:'R',key:'R'}],
 ['收益评分 P',f=>scoreDisplay(f.P),scoreSpec('P'),{score:'P',key:'P'}],
 ['风险评分 Q · 高分稳健',f=>scoreDisplay(f.Q),scoreSpec('Q'),{score:'Q',key:'Q'}],
 performanceRow('近3个月年化收益','3m','annual'),
 performanceRow('近3年年化收益','3y','annual'),
 ['近1年超额周胜率',f=>pct(f.excess_weekly_1y?.value),excessSpec,{key:'excess_win',excess:true,hint:excessHint}],
 performanceRow('近5年最大回撤','5y','mdd','low'),
 performanceRow('近1年年化波动','1y','vol','low'),
 performanceRow('近1年年化绝对下行','1y','down','low'),
 performanceRow('近1年夏普','1y','sharpe','high',num),
 performanceRow('近1年卡玛','1y','calmar','high',num),
 ['产品与持仓风格',null],['基金类型',f=>f.type],['当前持仓风格',f=>f.style],
 ['高频久期 / 年',f=>num(f.duration)],['公告敏感性久期 / 年',f=>num(f.announcement_duration)],['披露券久期 / 年',f=>num(f.holdings_duration)],['逐券估值覆盖',f=>pct(f.holdings_coverage)],['利率债比例',f=>pct(f.rate_share)],['资产杠杆',f=>num(f.leverage)],
 ['持有体验',null,null,{holdingGroup:true}], ...holdingFields(),
 ['规模与投资条件',null],['净资产 / 亿元',f=>f.size==null?'—':num(f.size/1e8)],['机构持有占比',f=>f.institution==null?'—':num(f.institution)+'%',null,{key:'institution',hint:institutionHint}],
 ['单一持有人期末占比',f=>holderConflict(f)?'资料冲突':noHolderGe20(f)?'<20%':f.concentration==null?SINGLE_HOLDER_UNDISCLOSED:num(f.concentration)+'%'],
 ['运作方式',f=>f.operation],['最短持有 / 月',f=>num(f.holding)],['天天基金申购 / 赎回',status],
 ['购买起点 / 元',f=>f.channel?.minimum??'未披露'],['日累计申购限额 / 元',f=>f.channel?.daily_limit??'未披露'],
 ['管理费 · 代表份额',f=>pct(f.management_fee),feeSpec('management_fee')],['托管费 · 代表份额',f=>pct(f.custodian_fee),feeSpec('custodian_fee')],['销售服务费 · 代表份额',f=>pct(f.sales_fee),feeSpec('sales_fee')],
 ['基金经理',f=>f.manager,null,{entity:'manager'}],['基金公司',f=>f.company,null,{entity:'company'}],['正式标签',f=>orderedTags(f.tags||[]).join(' · ')||'—'],['最新净值日',f=>f.nav_date],
 ['可投标签 · 当前规则',f=>investabilityLabel(getInvestability(f))],['可投核验说明',f=>{const v=getInvestability(f);return [v.reasons.join('；')||'符合当前可投标准',...(v.notes||[])].join('；')},null,{compact:true}]
];
const comparisons=fields.map(([,fn,spec])=>fn&&spec?compareField(fs,spec):null),comparisonFor=key=>comparisons[fields.findIndex(row=>row[3]?.key===key)],annualComparison=comparisonFor('3y-annual'),drawdownComparison=comparisonFor('5y-mdd');
const active=windows[range],activeSummary=[['annual','年化收益','high',pct],['mdd','最大回撤','low',pct],['vol','年化波动','low',pct],['sharpe','夏普','high',num]].map(([key,label,direction,format])=>({key,label,format,comparison:compareField(fs,{value:f=>active.metrics.get(f.id)?.[key],direction,...(direction==='low'?{best:'风险较低',worst:'风险较高'}:{})})}));
const rowCell=(f,index,row,rowIndex)=>{
 const [label,fn,,meta={}]=row,comparison=comparisons[rowIndex];
 if(meta.entity==='manager'){const managers=[...new Map((f.detail_v3?.managers||[]).filter(m=>m.is_current).map(m=>[m.id||m.name,m])).values()];return managers.length?managers.map(m=>m.id?`<a class="entity-link" href="#manager=${encodeURIComponent(m.id)}">${esc(m.name)}</a>`:esc(m.name)).join('、'):esc(f.manager);}
 if(meta.entity==='company')return f.company?`<a class="entity-link" href="#company=${encodeURIComponent(f.company)}">${esc(f.company)}</a>`:'—';
 if(meta.tracking)return trackingChips(f,{empty:true});
 if(meta.score)return scoreValue(f,meta.score,comparison,index,meta.gradeOnly);
 if(meta.excess){const m=f.excess_weekly_1y;return comparedValue(fn(f),comparison,index,'span',excessHint(f))+(m?'<small class="pk-cell-note">'+m.wins+'／'+m.n+' 周'+(m.value!=null&&!m.full_window?' · 可用历史':'')+'</small>':'')}
 if(label==='可投标签 · 当前规则')return `<span tabindex="0"${investabilityHintAttributes(f)}>${esc(fn(f))}</span>`;
 if(meta.compact)return `<span class="pk-evidence-link" tabindex="0"${investabilityHintAttributes(f)}>具体门槛与结果</span>`;
 if(label==='正式标签')return orderedTags(f.tags||[]).map(t=>'<span class="v3-tag" tabindex="0" '+tagHintAttributes(t,tagDescription(t,f),f)+'>'+esc(t)+'</span>').join(' ')||'—';
 return comparedValue(fn(f),comparison,index,'span',meta.hint?.(f)||'');
};
$('#pk-body').innerHTML=`<div class="pk-cards">${fs.map((f,i)=>`<article style="--fund-color:${colors[i]}"><button class="pk-remove" data-remove="${f.id}" aria-label="移除${esc(f.name)}">×</button><span class="pk-grade grade-${grade(f)==='未评级'?'unrated':grade(f)}" title="${esc(gradeDescription(f))}">${projectRating(f.R)}</span><h3><button data-open="${f.id}">${esc(f.name)}</button></h3><p>${f.code} · ${f.type} · ${esc(f.style)}</p><div><span>近3年共同年化${comparedValue(pct(metric(f,'3y')?.annual),annualComparison,i,'b',periodHint(metric(f,'3y')))}</span><span>近5年共同回撤${comparedValue(pct(metric(f,'5y')?.mdd),drawdownComparison,i,'b',periodHint(metric(f,'5y')))}</span></div></article>`).join('')}</div>
<div class="pk-legend"><span class="pk-best">红色较优</span><span class="pk-worst">绿色较弱</span><span>评分按固定等级色</span></div>
${fs.length<2?'<section class="panel empty">已加入1个产品，继续在上方搜索添加另一只基金。</section>':`<section class="panel pk-performance"><div class="toolbar"><h2>收益与回撤 · 共同区间</h2><div class="rangechips">${[['1y','近一年'],['3y','近三年'],['5y','近五年']].map(([value,label])=>`<button data-range="${value}" class="${value===range?'active':''}">${label}</button>`).join('')}</div></div><div class="pk-chart-layout"><div class="pk-chart-main">${active.observations>1?combinedChart(active.series,{title:'基金共同区间收益与回撤',excessChoices:active.excessChoices}):'<div class="empty">缺少共同有效区间</div>'}${active.missingMarkets?.length?`<small>${active.missingMarkets.join('、')} · 暂无同期数据</small>`:''}</div><aside class="pk-chart-summary"><h3>当前区间对比</h3><p class="pk-common-dates" title="${esc(periodHint(active.metrics.values().next().value))}">${active.start||'—'} 至 ${active.end||'—'}<small>${active.n} 个共同有效周</small></p>${fs.map((f,i)=>`<article style="--fund-color:${colors[i]}"><h4>${esc(f.name)}</h4><div>${activeSummary.map(m=>`<span data-summary-metric="${m.key}">${m.label}${comparedValue(m.format(active.metrics.get(f.id)?.[m.key]),m.comparison,i,'strong',periodHint(active.metrics.get(f.id)))}</span>`).join('')}</div></article>`).join('')}</aside></div></section>`}
<section class="panel pk-comparison-panel"><div class="toolbar"><h2>逐项比较</h2><button id="pk-export">导出对比表</button></div><div class="tablewrap pk-table"><table><thead><tr><th>比较维度</th>${fs.map((f,i)=>`<th style="border-top:3px solid ${colors[i]}">${esc(f.name)}</th>`).join('')}</tr></thead><tbody>${fields.map((row,rowIndex)=>row[1]?`<tr class="${row[2]?'pk-metric-row':''}" ${row[3]?.holdingMonths?`data-holding-months="${row[3].holdingMonths}" ${row[3].holdingMonths!==selectedHoldingMonths?'hidden':''}`:''} ${row[3]?.key?`data-pk-metric="${row[3].key}"`:''}><td>${row[0]}</td>${fs.map((f,i)=>`<td class="${comparisons[rowIndex]?.marks[i]?'pk-cell-'+comparisons[rowIndex].marks[i].kind:''}">${rowCell(f,i,row,rowIndex)}</td>`).join('')}</tr>`:`<tr class="pk-section"><td colspan="${fs.length+1}">${row[3]?.holdingGroup?holdingHeading():row[0]}</td></tr>`).join('')}</tbody></table></div></section>
${fs.length<2?'':`<div class="pk-matrices"><section class="panel"><h2 title="仅使用双方实际起止日期相同的周收益，至少20对有效观测。">收益相关性 · 近一年 ⓘ</h2>${matrix(fs,(a,b)=>num(corr(a,b)))}</section><section class="panel"><h2 title="仅同一报告期；共同债券占净资产比例取较小者加总，仅反映已披露持仓。">已披露持仓重叠 ⓘ</h2>${matrix(fs,(a,b)=>pct(overlap(a,b)))}</section></div>`}`;

const comparisonTable = $('#pk-body .pk-table');
comparisonTable.querySelectorAll('[data-holding-period]').forEach(button => button.onclick = () => {
  selectedHoldingMonths = Number(button.dataset.holdingPeriod);
  comparisonTable.querySelectorAll('[data-holding-period]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  comparisonTable.querySelectorAll('[data-holding-months]').forEach(row => row.hidden = Number(row.dataset.holdingMonths) !== selectedHoldingMonths);
});
document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>ctx.add(b.dataset.remove));document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>ctx.open(b.dataset.open));document.querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>{range=b.dataset.range;mountPK(ctx)});bindChartTooltips($('#pk-body'));if($('#pk-export'))$('#pk-export').onclick=()=>{const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';let lines=[['指标',...fs.map(f=>f.name)],...fields.filter(x=>x[1]).flatMap(([label,fn,,meta={}])=>{
 const name=meta.holdingMonths?'持有'+meta.holdingMonths+'个月 · '+label:label;
 return [[name,...fs.map(fn)],...(meta.hint?[[name+' · 观测口径',...fs.map(f=>meta.hint(f))]]:[])];
})];let url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='基金对比.csv';a.click();URL.revokeObjectURL(url)};
}
function matrix(fs,fn){return `<div class="tablewrap"><table><thead><tr><th></th>${fs.map(f=>`<th title="${esc(f.name)}">${f.code}</th>`).join('')}</tr></thead><tbody>${fs.map(a=>`<tr><td title="${esc(a.name)}">${a.code}</td>${fs.map(b=>`<td>${fn(a,b)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
